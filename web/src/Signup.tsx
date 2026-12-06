import { useState, type FormEvent } from 'react';
import { postSubscribe } from './api.ts';

export default function Signup({ defaultBusiness }: { defaultBusiness: string }) {
  const [email, setEmail] = useState('');
  const [business, setBusiness] = useState(defaultBusiness);
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setState('sending');
    try {
      await postSubscribe(email.trim(), business.trim());
      setState('done');
    } catch (err) {
      setError((err as Error).message);
      setState('idle');
    }
  };

  if (state === 'done') {
    return (
      <section className="rounded-xl border border-green-200 bg-green-50 p-5 text-green-900">
        <h2 className="text-lg font-semibold">Thanks, you're on the list!</h2>
        <p className="mt-1 text-sm">We'll email you when auto-replies are ready.</p>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-blue-200 bg-blue-50 p-5">
      <h2 className="text-lg font-semibold text-slate-900">Get early access to auto-replies</h2>
      <p className="mt-1 text-sm text-slate-600">Connect your Google profile, approve replies from your phone.</p>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <input
          type="email"
          required
          placeholder="Email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white p-3 text-base"
        />
        <input
          type="text"
          required
          maxLength={120}
          placeholder="Business name"
          autoComplete="organization"
          value={business}
          onChange={(e) => setBusiness(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white p-3 text-base"
        />
        {error && <p className="text-sm text-red-700">{error}</p>}
        <button
          type="submit"
          disabled={state === 'sending'}
          className="w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {state === 'sending' ? 'Joining…' : 'Join early access'}
        </button>
        <p className="text-center text-xs text-slate-500">No spam. Unsubscribe anytime.</p>
      </form>
    </section>
  );
}
