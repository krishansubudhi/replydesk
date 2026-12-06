import type { DayStats } from '../../shared/api.ts';

export interface KV {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

export const DAY_MS = 86_400_000;

export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

export async function getJson<T>(kv: KV, key: string): Promise<T | null> {
  const raw = await kv.get(key);
  return raw ? (JSON.parse(raw) as T) : null;
}

type Counters = Omit<DayStats, 'day'>;
const ZERO: Counters = { visits: 0, uniques: 0, returning: 0, drafts: 0, copies: 0, reviews: 0, usd: 0 };

export async function readDay(kv: KV, day: string): Promise<DayStats> {
  return { day, ...ZERO, ...(await getJson<Counters>(kv, `stats:${day}`)) };
}

// KV has no atomic increment; a lost update under a race only skews analytics slightly.
export async function bump(kv: KV, day: string, delta: Partial<Counters>): Promise<void> {
  const { day: _d, ...cur } = await readDay(kv, day);
  for (const [k, v] of Object.entries(delta) as [keyof Counters, number][]) cur[k] += v;
  await kv.put(`stats:${day}`, JSON.stringify(cur));
}

export async function lastDays(kv: KV, now: number, n = 30): Promise<DayStats[]> {
  const days: DayStats[] = [];
  for (let i = n - 1; i >= 0; i--) days.push(await readDay(kv, utcDay(now - i * DAY_MS)));
  return days;
}

export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Records a visit/draft/copy. Only the salted hash of the visitor is stored.
export async function recordEvent(kv: KV, type: 'visit' | 'draft' | 'copy', hash: string, now: number) {
  const day = utcDay(now);
  const delta: Partial<Counters> = {};
  if (type === 'visit') delta.visits = 1;
  if (type === 'draft') delta.drafts = 1;
  if (type === 'copy') delta.copies = 1;
  if (!(await kv.get(`seen:${day}:${hash}`))) {
    await kv.put(`seen:${day}:${hash}`, '1', { expirationTtl: 2 * 86_400 });
    delta.uniques = 1;
    const first = await kv.get(`first:${hash}`);
    if (!first) await kv.put(`first:${hash}`, day);
    else if (first < day) delta.returning = 1;
  }
  await bump(kv, day, delta);
}
