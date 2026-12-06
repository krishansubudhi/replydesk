import { useEffect, useRef, useState } from 'react';
import type { Tone } from '../../shared/api.ts';
import { postEvent, postReplies } from './api.ts';
import Drafts, { type Draft } from './Drafts.tsx';
import { splitReviews } from './parse.ts';
import Signup from './Signup.tsx';

const EXAMPLE = `Maria G
★★★★★ a week ago
Best haircut I've had in years! Jess listened to exactly what I wanted and the salon was spotless. Booking again next month.

Tom R
★★☆☆☆ 2 months ago
Waited 25 minutes past my appointment time and nobody apologized. The cut was fine but the wait ruined it.`;

const TONES: { id: Tone; label: string }[] = [
  { id: 'warm', label: 'Warm' },
  { id: 'professional', label: 'Professional' },
  { id: 'short', label: 'Short' },
];

function useStored(key: string): [string, (v: string) => void] {
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(key) ?? '';
    } catch {
      return '';
    }
  });
  const set = (v: string) => {
    setValue(v);
    try {
      localStorage.setItem(key, v);
    } catch {
      // storage blocked
    }
  };
  return [value, set];
}

const input = 'w-full rounded-lg border border-slate-300 bg-white p-3 text-base focus:border-blue-500 focus:outline-none';

export default function App() {
  const [text, setText] = useState('');
  const [tone, setTone] = useState<Tone>('warm');
  const [business, setBusiness] = useStored('replydesk.business');
  const [signoff, setSignoff] = useStored('replydesk.signoff');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [remaining, setRemaining] = useState<number | null>(null);
  const visited = useRef(false);

  useEffect(() => {
    if (visited.current) return;
    visited.current = true;
    postEvent('visit');
  }, []);

  const reviews = splitReviews(text);

  const draft = async () => {
    if (!reviews.length || loading) return;
    setLoading(true);
    setError('');
    try {
      const res = await postReplies({
        reviews,
        tone,
        businessName: business.trim() || undefined,
        signoff: signoff.trim() || undefined,
      });
      setDrafts(reviews.map((review, i) => ({ review, reply: res.replies[i]?.reply ?? '' })));
      setRemaining(res.remainingToday);
      postEvent('draft');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900">
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-6 sm:py-10">
        <header>
          <h1 className="flex items-center gap-2 text-2xl font-bold sm:text-3xl">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-8 w-8" />
            ReplyDesk
          </h1>
          <p className="mt-1 text-slate-600">Free AI replies to your Google reviews, in seconds.</p>
        </header>

        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div>
            <div className="flex items-end justify-between gap-2">
              <label htmlFor="reviews" className="text-sm font-medium text-slate-700">
                Paste one or more reviews (separate with a blank line)
              </label>
              <button
                type="button"
                onClick={() => setText(EXAMPLE)}
                className="shrink-0 text-sm font-medium text-blue-600 hover:underline"
              >
                Try an example
              </button>
            </div>
            <textarea
              id="reviews"
              rows={8}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={'Great service, friendly staff…\n\nWaited too long for my order…'}
              className={`${input} mt-2`}
            />
            <p className="mt-1 text-sm text-slate-500">
              {reviews.length === 1 ? '1 review detected' : `${reviews.length} reviews detected`}
              {reviews.length === 10 && ' (max 10 at a time)'}
            </p>
          </div>

          <fieldset>
            <legend className="text-sm font-medium text-slate-700">Tone</legend>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {TONES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={tone === t.id}
                  onClick={() => setTone(t.id)}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium ${
                    tone === t.id ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-3 sm:grid-cols-2">
            <input
              className={input}
              maxLength={80}
              placeholder="Business name (optional)"
              value={business}
              onChange={(e) => setBusiness(e.target.value)}
            />
            <input
              className={input}
              maxLength={80}
              placeholder="Sign-off, e.g. Maria, Owner (optional)"
              value={signoff}
              onChange={(e) => setSignoff(e.target.value)}
            />
          </div>

          <button
            type="button"
            onClick={draft}
            disabled={!reviews.length || loading}
            className="w-full rounded-lg bg-blue-600 px-4 py-3 text-lg font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? 'Drafting…' : 'Draft replies'}
          </button>
          {remaining !== null && (
            <p className="text-center text-sm text-slate-500">{remaining} free reviews left today</p>
          )}
        </section>

        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
            {error}
          </div>
        )}

        {drafts.length > 0 && <Drafts drafts={drafts} setDrafts={setDrafts} />}

        <Signup defaultBusiness={business} />

        <footer className="space-y-1 pb-6 text-center text-xs text-slate-500">
          <p>Free while in beta. Replies are drafts — read before posting.</p>
          <p>We don't store your reviews. We count visits anonymously.</p>
        </footer>
      </main>
    </div>
  );
}
