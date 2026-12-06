import { useState } from 'react';
import type { Review } from '../../shared/api.ts';
import { postEvent } from './api.ts';

export interface Draft {
  review: Review;
  reply: string;
}

function Stars({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <span className="text-amber-500" aria-label={`${n} out of 5 stars`}>
      {'★'.repeat(n)}
      <span className="text-slate-300">{'★'.repeat(5 - n)}</span>
    </span>
  );
}

function DraftCard({ draft, onChange }: { draft: Draft; onChange: (reply: string) => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(draft.reply);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard blocked: user can still select the text
    }
    postEvent('copy');
  };
  const snippet = draft.review.text.length > 160 ? draft.review.text.slice(0, 160) + '…' : draft.review.text;
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-x-2 text-sm text-slate-500">
        {draft.review.author && <span className="font-medium text-slate-700">{draft.review.author}</span>}
        <Stars n={draft.review.stars} />
      </div>
      <p className="mt-1 break-words text-sm text-slate-600 italic">"{snippet}"</p>
      <label className="mt-3 block text-xs font-semibold tracking-wide text-slate-500 uppercase">Your reply</label>
      <textarea
        className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-base focus:border-blue-500 focus:outline-none"
        rows={5}
        value={draft.reply}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        onClick={copy}
        className="mt-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </li>
  );
}

export default function Drafts({ drafts, setDrafts }: { drafts: Draft[]; setDrafts: (d: Draft[]) => void }) {
  return (
    <ul className="space-y-4">
      {drafts.map((d, i) => (
        <DraftCard
          key={i}
          draft={d}
          onChange={(reply) => setDrafts(drafts.map((x, j) => (j === i ? { ...x, reply } : x)))}
        />
      ))}
    </ul>
  );
}
