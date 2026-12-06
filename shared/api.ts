// Request/response types shared by the worker and the frontend.

export interface Review {
  author?: string;
  stars?: number;
  text: string;
}

export type Tone = 'warm' | 'professional' | 'short';

export interface RepliesRequest {
  reviews: Review[];
  tone: Tone;
  businessName?: string;
  signoff?: string;
  visitorId: string;
}

export interface RepliesResponse {
  replies: { reply: string }[];
  remainingToday: number;
}

export interface ApiError {
  error: 'limit' | 'daily_cap' | 'paused' | 'bad_input' | 'upstream';
  retryAfterSec?: number;
}

export interface EventRequest {
  type: 'visit' | 'draft' | 'copy';
  visitorId: string;
}

export interface SubscribeRequest {
  email: string;
  businessName: string;
  visitorId: string;
}

export interface DayStats {
  day: string;
  visits: number;
  uniques: number;
  returning: number;
  drafts: number;
  copies: number;
  reviews: number;
  usd: number;
}

export interface StatsResponse {
  days: DayStats[];
  subscribers: number;
  todayUsd: number;
  capUsd: number;
  paused: boolean;
}
