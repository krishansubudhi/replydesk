import type { ApiError, EventRequest, RepliesRequest, RepliesResponse, SubscribeRequest } from '../../shared/api.ts';
import { API_BASE } from './config.ts';
import { visitorId } from './visitor.ts';

export class FriendlyError extends Error {}

export function friendlyMessage(e: Partial<ApiError> | null | undefined): string {
  switch (e?.error) {
    case 'limit':
      return e.retryAfterSec
        ? `Please wait ${e.retryAfterSec} seconds and try again.`
        : "You've hit today's free limit (20 reviews a day). Come back tomorrow.";
    case 'daily_cap':
      return "We're at today's free capacity. Please try again tomorrow.";
    case 'paused':
      return 'Drafting is paused for a moment. Please try again later.';
    case 'bad_input':
      return 'Each review can be up to 1,500 characters, 10 at a time.';
    default:
      return 'Something went wrong drafting. Please try again.';
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new FriendlyError(friendlyMessage(null));
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new FriendlyError(friendlyMessage(data as ApiError | null));
  return data as T;
}

export function postReplies(req: Omit<RepliesRequest, 'visitorId'>): Promise<RepliesResponse> {
  return post<RepliesResponse>('/api/replies', { ...req, visitorId });
}

export function postEvent(type: EventRequest['type']): void {
  const body: EventRequest = { type, visitorId };
  try {
    fetch(API_BASE + '/api/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // analytics must never break the page
  }
}

export async function postSubscribe(email: string, businessName: string): Promise<void> {
  const body: SubscribeRequest = { email, businessName, visitorId };
  try {
    await post<{ ok: true }>('/api/subscribe', body);
  } catch {
    throw new FriendlyError('Please check your email and business name, then try again.');
  }
}
