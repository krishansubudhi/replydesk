import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.ts';

const KEY = 'sk-ant-TESTKEY';
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 6, 12, 0, 0);
const bodies: string[] = []; // every response body, checked for the key at the end

class MemKV {
  m = new Map<string, string>();
  async get(k: string) { return this.m.get(k) ?? null; }
  async put(k: string, v: string, _o?: { expirationTtl?: number }) { this.m.set(k, v); }
  async delete(k: string) { this.m.delete(k); }
}

function makeEnv(over: Record<string, unknown> = {}) {
  const clock = { t: T0 };
  const usage = { input_tokens: 1000, output_tokens: 200 };
  const calls: any[] = [];
  const fakeFetch = async (_url: any, init: any) => {
    const req = JSON.parse(init.body);
    calls.push({ headers: init.headers, req });
    const n = Number(/There are (\d+) reviews/.exec(req.messages[0].content)![1]);
    const replies = Array.from({ length: n }, (_, i) => `Thanks for review ${i + 1}.`);
    const text = '```json\n' + JSON.stringify({ replies }) + '\n```';
    return new Response(JSON.stringify({ content: [{ type: 'text', text }], usage }), { status: 200 });
  };
  const env: any = {
    KV: new MemKV(), ANTHROPIC_API_KEY: KEY, STATS_TOKEN: 'stat-token-123', HASH_SALT: 'salt',
    DAILY_USD_CAP: '6', KILL: '0', ALLOWED_ORIGIN: 'https://krishansubudhi.github.io', MODEL: 'claude-haiku-4-5',
    ANTHROPIC_FETCH: fakeFetch, NOW: () => clock.t, ...over,
  };
  return { env, clock, usage, calls };
}

async function call(env: any, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await worker.fetch(
    new Request('https://api.example' + path, {
      method, headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
  );
  const text = await res.text();
  bodies.push(text);
  return { status: res.status, headers: res.headers, json: text ? JSON.parse(text) : null };
}

const reviews = (n: number) => Array.from({ length: n }, (_, i) => ({ author: 'Ann Lee', stars: 5, text: `Great food ${i}` }));
const ask = (env: any, n: number, visitorId = 'visitor-0001') => call(env, 'POST', '/api/replies', { reviews: reviews(n), tone: 'warm', visitorId });

test('replies: shape, CORS, headers to Anthropic', async () => {
  const { env, calls } = makeEnv();
  const r = await ask(env, 3);
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.json).sort(), ['remainingToday', 'replies']);
  assert.equal(r.json.replies.length, 3);
  for (const x of r.json.replies) assert.equal(typeof x.reply, 'string');
  assert.equal(r.json.remainingToday, 17);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://krishansubudhi.github.io');
  assert.equal(calls[0].headers['x-api-key'], KEY);
  assert.equal(calls[0].headers['anthropic-version'], '2023-06-01');
  assert.equal(calls[0].req.max_tokens, 900);
  const local = await call(env, 'OPTIONS', '/api/replies', undefined, { Origin: 'http://localhost:5173' });
  assert.equal(local.status, 204);
  assert.equal(local.headers.get('Access-Control-Allow-Origin'), 'http://localhost:5173');
});

test('replies: 21st review and 10 s gap give limit', async () => {
  const { env, clock } = makeEnv();
  assert.equal((await ask(env, 10)).status, 200);
  const quick = await ask(env, 1);
  assert.equal(quick.status, 429);
  assert.equal(quick.json.error, 'limit');
  assert.ok(quick.json.retryAfterSec > 0 && quick.json.retryAfterSec <= 10);
  clock.t += 11_000;
  assert.equal((await ask(env, 10)).json.remainingToday, 0);
  clock.t += 11_000;
  const over = await ask(env, 1);
  assert.equal(over.status, 429);
  assert.equal(over.json.error, 'limit');
  assert.equal((await ask(env, 1, 'other-visitor-02')).status, 200); // another visitor is unaffected
  clock.t += DAY;
  assert.equal((await ask(env, 1)).status, 200); // new UTC day resets
});

test('replies: rotating visitor ids from one IP stops at 60 reviews', async () => {
  const { env } = makeEnv();
  for (let i = 0; i < 6; i++) assert.equal((await ask(env, 10, `rotating-id-${i}`)).status, 200);
  const r = await ask(env, 1, 'rotating-id-new');
  assert.equal(r.status, 429);
  assert.equal(r.json.error, 'limit');
});

test('replies: spend over cap gives daily_cap', async () => {
  const { env, usage } = makeEnv({ DAILY_USD_CAP: '0.5' });
  usage.input_tokens = 500_000; // $0.50
  assert.equal((await ask(env, 1)).status, 200);
  const r = await ask(env, 1, 'visitor-0002');
  assert.equal(r.status, 429);
  assert.deepEqual(r.json, { error: 'daily_cap' });
});

test('replies: kill switch gives paused', async () => {
  const a = makeEnv({ KILL: '1' });
  assert.deepEqual([(await ask(a.env, 1)).status, (await ask(a.env, 1)).json], [503, { error: 'paused' }]);
  const b = makeEnv();
  await b.env.KV.put('kill', '1');
  const r = await ask(b.env, 1);
  assert.equal(r.status, 503);
  assert.equal(r.json.error, 'paused');
  assert.equal((await call(b.env, 'GET', '/api/health')).json.paused, true);
});

test('replies: bad input and upstream failure', async () => {
  const { env } = makeEnv();
  const r = await ask(env, 11);
  assert.equal(r.status, 400);
  assert.equal(r.json.error, 'bad_input');
  assert.equal((await call(env, 'POST', '/api/replies', { reviews: reviews(1), tone: 'rude', visitorId: 'visitor-0001' })).status, 400);
  env.ANTHROPIC_FETCH = async () => new Response(JSON.stringify({ content: [{ type: 'text', text: '{"replies":["only one"]}' }], usage: {} }));
  const bad = await ask(env, 2);
  assert.equal(bad.status, 502);
  assert.equal(bad.json.error, 'upstream');
});

test('events: visits, uniques, returning', async () => {
  const { env, clock } = makeEnv();
  const today = async () => (await call(env, 'GET', '/api/stats?token=stat-token-123')).json.days.at(-1);
  await call(env, 'POST', '/api/event', { type: 'visit', visitorId: 'visitor-aaaa' });
  await call(env, 'POST', '/api/event', { type: 'visit', visitorId: 'visitor-aaaa' });
  await call(env, 'POST', '/api/event', { type: 'draft', visitorId: 'visitor-aaaa' });
  let d = await today();
  assert.deepEqual([d.visits, d.uniques, d.returning, d.drafts], [2, 1, 0, 1]);
  clock.t += DAY;
  await call(env, 'POST', '/api/event', { type: 'visit', visitorId: 'visitor-aaaa' });
  await call(env, 'POST', '/api/event', { type: 'visit', visitorId: 'visitor-bbbb' });
  await call(env, 'POST', '/api/event', { type: 'copy', visitorId: 'visitor-bbbb' });
  d = await today();
  assert.deepEqual([d.visits, d.uniques, d.returning, d.copies], [2, 2, 1, 1]);
  for (const k of env.KV.m.keys()) assert.ok(!k.includes('visitor-'), `raw id stored in ${k}`);
  for (const v of env.KV.m.values()) assert.ok(!v.includes('visitor-') && !v.includes('1.2.3.4'));
});

test('subscribe: stores business name, counts once', async () => {
  const { env } = makeEnv();
  const sub = { email: 'Owner@Cafe.com', businessName: 'Corner Cafe', visitorId: 'visitor-0001' };
  assert.deepEqual((await call(env, 'POST', '/api/subscribe', sub)).json, { ok: true });
  await call(env, 'POST', '/api/subscribe', { ...sub, email: 'owner@cafe.com' });
  assert.equal(JSON.parse(env.KV.m.get('sub:owner@cafe.com')).businessName, 'Corner Cafe');
  assert.equal((await call(env, 'POST', '/api/subscribe', { ...sub, email: 'nope' })).status, 400);
  assert.equal((await call(env, 'GET', '/api/stats?token=stat-token-123')).json.subscribers, 1);
});

test('stats: token required; shape', async () => {
  const { env } = makeEnv();
  await ask(env, 2);
  assert.equal((await call(env, 'GET', '/api/stats')).status, 401);
  assert.equal((await call(env, 'GET', '/api/stats?token=wrong')).status, 401);
  assert.equal((await call({ ...env, STATS_TOKEN: undefined }, 'GET', '/api/stats?token=')).status, 401);
  const s = await call(env, 'GET', '/api/stats?token=stat-token-123');
  assert.equal(s.status, 200);
  assert.deepEqual(Object.keys(s.json).sort(), ['capUsd', 'days', 'paused', 'subscribers', 'todayUsd']);
  assert.equal(s.json.days.length, 30);
  const d = s.json.days.at(-1);
  assert.deepEqual(Object.keys(d).sort(), ['copies', 'day', 'drafts', 'returning', 'reviews', 'uniques', 'usd', 'visits']);
  assert.equal(d.reviews, 2);
  assert.ok(Math.abs(s.json.todayUsd - 0.002) < 1e-9 && Math.abs(d.usd - 0.002) < 1e-9);
  assert.equal(s.json.capUsd, 6);
  assert.equal((await call(env, 'GET', '/api/nope')).status, 404);
});

test('the API key never appears in any response', () => {
  assert.ok(bodies.length > 20);
  for (const b of bodies) assert.ok(!b.includes(KEY) && !b.includes('sk-ant'));
});
