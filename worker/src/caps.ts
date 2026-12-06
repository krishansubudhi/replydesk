import type { ApiError } from '../../shared/api.ts';
import { type KV, utcDay, getJson } from './stats.ts';

export const REVIEWS_PER_DAY = 20;
export const MIN_GAP_MS = 10_000;
// One IP (an office, or someone rotating visitor ids) gets 3 visitors' worth.
export const REVIEWS_PER_IP_DAY = 60;
export const USD_PER_INPUT_TOKEN = 1 / 1_000_000;
export const USD_PER_OUTPUT_TOKEN = 5 / 1_000_000;

interface VisitorUse {
  day: string;
  count: number;
  last: number;
}

export async function isPaused(kv: KV, kill: string | undefined): Promise<boolean> {
  return kill === '1' || (await kv.get('kill')) !== null;
}

export async function spentToday(kv: KV, now: number): Promise<number> {
  return Number((await kv.get(`spend:${utcDay(now)}`)) ?? 0);
}

export function costUsd(usage: { input_tokens?: number; output_tokens?: number }): number {
  return (usage.input_tokens ?? 0) * USD_PER_INPUT_TOKEN + (usage.output_tokens ?? 0) * USD_PER_OUTPUT_TOKEN;
}

export async function addSpend(kv: KV, now: number, usd: number): Promise<void> {
  const key = `spend:${utcDay(now)}`;
  await kv.put(key, String((await spentToday(kv, now)) + usd), { expirationTtl: 40 * 86_400 });
}

async function usedToday(kv: KV, hash: string, now: number): Promise<VisitorUse> {
  const u = await getJson<VisitorUse>(kv, `v:${hash}`);
  const day = utcDay(now);
  return u && u.day === day ? u : { day, count: 0, last: u?.last ?? 0 };
}

// Returns an error if this visitor may not draft `n` more reviews right now.
export async function checkVisitor(
  kv: KV,
  hash: string,
  n: number,
  now: number,
  max = REVIEWS_PER_DAY,
  gapMs = MIN_GAP_MS,
): Promise<ApiError | null> {
  const u = await usedToday(kv, hash, now);
  const wait = u.last + gapMs - now;
  if (wait > 0) return { error: 'limit', retryAfterSec: Math.ceil(wait / 1000) };
  if (u.count + n > max) return { error: 'limit' };
  return null;
}

// Records the use and returns how many reviews remain today.
export async function recordVisitor(kv: KV, hash: string, n: number, now: number, max = REVIEWS_PER_DAY): Promise<number> {
  const u = await usedToday(kv, hash, now);
  const next = { day: u.day, count: u.count + n, last: now };
  await kv.put(`v:${hash}`, JSON.stringify(next), { expirationTtl: 2 * 86_400 });
  return Math.max(0, max - next.count);
}
