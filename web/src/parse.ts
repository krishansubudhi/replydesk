import type { Review } from '../../shared/api.ts';

export const MAX_REVIEWS = 10;

const STAR_CHARS = /^[★☆⭐\s]+$/;
const AGE = /^(new|edited)?\s*(a|an|one|\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago$/i;
const META = [
  /^\d[\d,.]*\s+reviews?$/i,
  /^\d[\d,.]*\s+photos?$/i,
  /^local guide\b.*$/i,
  /^new$/i,
  /^edited$/i,
  /^more$/i,
  /^like$/i,
  /^share$/i,
  /^[·•\s]+$/,
];

function starsOf(line: string): number | undefined {
  let s = line.trim();
  // strip a trailing age, e.g. "★★★★★ a week ago"
  s = s.replace(/\s*(new|edited)?\s*(a|an|one|\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago$/i, '').trim();
  if (!s) return undefined;
  let n: number | undefined;
  if (STAR_CHARS.test(s)) n = (s.match(/[★⭐]/g) ?? []).length;
  else {
    const m =
      s.match(/^rated\s+(\d(?:\.\d)?)\s+out\s+of\s+5$/i) ??
      s.match(/^(\d(?:\.\d)?)\s*\/\s*5(?:\s+stars?)?$/i) ??
      s.match(/^(\d(?:\.\d)?)\s*(?:stars?|★)$/i);
    if (m) n = Math.round(Number(m[1]));
  }
  return n !== undefined && n >= 1 && n <= 5 ? n : undefined;
}

const isMeta = (line: string) => AGE.test(line) || META.some((re) => re.test(line));

function looksLikeName(line: string): boolean {
  return line.length <= 40 && !/[.!?]$/.test(line) && line.split(/\s+/).length <= 4;
}

function parseBlock(block: string): Review | null {
  const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
  let author: string | undefined;
  let stars: number | undefined;
  let i = 0;
  // Only the leading lines can be header (name / metadata / stars).
  const header = (l: string) => isMeta(l) || starsOf(l) !== undefined;
  if (lines.length > 1 && looksLikeName(lines[0]) && !header(lines[0]) && lines.slice(1, 4).some(header)) {
    author = lines[0];
    i = 1;
  }
  // Consume header lines, but always leave at least one line as the review text.
  while (i < lines.length - 1 && header(lines[i])) {
    stars ??= starsOf(lines[i]);
    i++;
  }
  const text = lines.slice(i).join('\n').trim();
  if (!text) return null;
  const r: Review = { text };
  if (author) r.author = author;
  if (stars !== undefined) r.stars = stars;
  return r;
}

export function splitReviews(input: string): Review[] {
  const blocks = input.replace(/\r\n?/g, '\n').split(/\n\s*\n/);
  const out: Review[] = [];
  for (const b of blocks) {
    if (out.length >= MAX_REVIEWS) break;
    const r = parseBlock(b);
    if (r) out.push(r);
  }
  return out;
}
