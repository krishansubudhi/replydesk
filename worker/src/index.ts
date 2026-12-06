import type { ApiError, RepliesRequest, RepliesResponse, StatsResponse } from '../../shared/api.ts';
import { REVIEWS_PER_IP_DAY, addSpend, checkVisitor, costUsd, isPaused, recordVisitor, spentToday } from './caps.ts';
import { draftReplies } from './replies.ts';
import { type KV, bump, lastDays, recordEvent, sha256Hex, utcDay } from './stats.ts';

export interface Env {
  KV: KV;
  ANTHROPIC_API_KEY: string;
  STATS_TOKEN?: string;
  HASH_SALT?: string;
  DAILY_USD_CAP: string;
  KILL: string;
  ALLOWED_ORIGIN: string;
  MODEL: string;
  ANTHROPIC_FETCH?: typeof fetch; // tests inject a fake
  NOW?: () => number; // tests inject a clock
}

const TONES = ['warm', 'professional', 'short'];
const EVENTS = ['visit', 'draft', 'copy'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const str = (v: unknown, min: number, max: number) => typeof v === 'string' && v.length >= min && v.length <= max;
const optStr = (v: unknown, max: number) => v === undefined || v === null || str(v, 0, max);

function validReplies(b: any): b is RepliesRequest {
  if (!b || !Array.isArray(b.reviews) || b.reviews.length < 1 || b.reviews.length > 10) return false;
  const reviewsOk = b.reviews.every(
    (r: any) =>
      r && str(r.text, 1, 1500) && optStr(r.author, 80) &&
      (r.stars === undefined || r.stars === null || (Number.isInteger(r.stars) && r.stars >= 1 && r.stars <= 5)),
  );
  return reviewsOk && TONES.includes(b.tone) && optStr(b.businessName, 80) && optStr(b.signoff, 80) && str(b.visitorId, 8, 64);
}

function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

async function handle(req: Request, env: Env, now: number): Promise<[number, unknown]> {
  const url = new URL(req.url);
  const kv = env.KV;
  const fail = (status: number, e: ApiError): [number, unknown] => [status, e];
  const salt = env.HASH_SALT ?? '';

  if (req.method === 'GET' && url.pathname === '/api/health') return [200, { ok: true, paused: await isPaused(kv, env.KILL) }];

  if (req.method === 'GET' && url.pathname === '/api/stats') {
    const token = url.searchParams.get('token') ?? '';
    if (!env.STATS_TOKEN || !safeEqual(token, env.STATS_TOKEN)) return [401, { error: 'unauthorized' }];
    const out: StatsResponse = {
      days: await lastDays(kv, now),
      subscribers: Number((await kv.get('subs:count')) ?? 0),
      todayUsd: await spentToday(kv, now),
      capUsd: Number(env.DAILY_USD_CAP),
      paused: await isPaused(kv, env.KILL),
    };
    return [200, out];
  }

  if (req.method !== 'POST' || !['/api/replies', '/api/event', '/api/subscribe'].includes(url.pathname)) {
    return [404, { error: 'not_found' }];
  }
  const body: any = await req.json().catch(() => null);

  if (url.pathname === '/api/event') {
    if (!body || !EVENTS.includes(body.type) || !str(body.visitorId, 8, 64)) return fail(400, { error: 'bad_input' });
    await recordEvent(kv, body.type, await sha256Hex(salt + body.visitorId), now);
    return [200, { ok: true }];
  }

  if (url.pathname === '/api/subscribe') {
    if (!body || !str(body.email, 3, 254) || !EMAIL.test(body.email) || !str(body.businessName?.trim(), 1, 120)) {
      return fail(400, { error: 'bad_input' });
    }
    const key = `sub:${body.email.toLowerCase()}`;
    const isNew = (await kv.get(key)) === null;
    await kv.put(key, JSON.stringify({ email: body.email, businessName: body.businessName.trim(), day: utcDay(now) }));
    if (isNew) await kv.put('subs:count', String(Number((await kv.get('subs:count')) ?? 0) + 1));
    return [200, { ok: true }];
  }

  // POST /api/replies
  if (!validReplies(body)) return fail(400, { error: 'bad_input' });
  if (await isPaused(kv, env.KILL)) return fail(503, { error: 'paused' });
  if ((await spentToday(kv, now)) >= Number(env.DAILY_USD_CAP)) return fail(429, { error: 'daily_cap' });
  const ip = req.headers.get('CF-Connecting-IP') ?? '';
  const hash = await sha256Hex(salt + ip + body.visitorId);
  const n = body.reviews.length;
  const ipHash = await sha256Hex(salt + 'ip:' + ip);
  const limited =
    (await checkVisitor(kv, hash, n, now)) ?? (await checkVisitor(kv, ipHash, n, now, REVIEWS_PER_IP_DAY, 0));
  if (limited) return fail(429, limited);

  let result;
  try {
    result = await draftReplies(body, env.ANTHROPIC_API_KEY, env.MODEL, env.ANTHROPIC_FETCH ?? fetch);
  } catch (e: any) {
    if (e?.usage) await addSpend(kv, now, costUsd(e.usage)); // tokens were spent even if output was unusable
    return fail(502, { error: 'upstream' });
  }
  const usd = costUsd(result.usage);
  await addSpend(kv, now, usd);
  await bump(kv, utcDay(now), { usd, reviews: n });
  await recordVisitor(kv, ipHash, n, now, REVIEWS_PER_IP_DAY);
  const remainingToday = await recordVisitor(kv, hash, n, now);
  const out: RepliesResponse = { replies: result.replies.map((reply) => ({ reply })), remainingToday };
  return [200, out];
}

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin');
  const allowed = origin === 'http://localhost:5173' ? origin : env.ALLOWED_ORIGIN;
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export default {
  async fetch(req: Request, env: Env, _ctx?: unknown): Promise<Response> {
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    let status: number;
    let body: unknown;
    try {
      [status, body] = await handle(req, env, env.NOW ? env.NOW() : Date.now());
    } catch {
      [status, body] = [500, { error: 'internal' }];
    }
    return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  },
};
