import { FormEvent, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Send, Wrench } from 'lucide-react';
import AddressInput from './AddressInput';
import { formatPhone, isCompletePhone } from '../lib/format';

type Info = { first: string; type: string };
const COPY: Record<string, { h: string; p: string }> = {
  realtor: { h: 'Getting a home ready to sell, or just bought one?', p: 'Foggy glass, failed seals and sticky hardware show up on inspections. We repair them fast, without replacing the whole window.' },
  contractor: { h: 'Window problems on the job?', p: 'We fix foggy glass, drafts, broken hardware and sticky patio doors so you can keep the project moving.' },
  property_manager: { h: 'Window or patio door issues in a unit?', p: 'Fogged units, drafts, locks and rollers repaired quickly and affordably, with minimal disruption to tenants.' },
  customer: { h: 'Your friend thought we could help', p: 'We repair foggy glass, drafty windows and sticky doors for a fraction of the cost of replacing them.' },
  other: { h: 'Windows or doors giving you trouble?', p: 'Foggy glass, drafts and sticky doors: we repair them for a fraction of the cost of new windows.' }
};

/** Public page at /r/<partner-code>. No login: the code in the link credits the lead to that partner. */
export default function PublicReferral({ code }: { code?: string } = {}) {
  const ref = useMemo(() => code ?? decodeURIComponent(window.location.pathname.split('/')[2] ?? ''), [code]);
  const openedAt = useMemo(() => Date.now(), []);
  const [form, setForm] = useState({ name: '', phone: '', address: '', notes: '', website: '', email: '' });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [info, setInfo] = useState<Info | null>(null);
  useEffect(() => {
    if (!ref) return;
    fetch(`/.netlify/functions/referral-info?ref=${encodeURIComponent(ref)}`)
      .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && typeof d.first === 'string') setInfo(d as Info); }).catch(() => {});
  }, [ref]);
  const copy = COPY[info?.type ?? 'other'] ?? COPY.other;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(''); setFieldErrors({});
    if (!isCompletePhone(form.phone)) return setFieldErrors({ phone: 'Enter a 10-digit cell phone number.' });
    if (!consent) return setFieldErrors({ consent: 'Please tick the box so we can contact you.' });
    setBusy(true);
    try {
      const res = await fetch('/.netlify/functions/submit-referral', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref, name: form.name, phone: form.phone, email: form.email, address: form.address, notes: form.notes, consent, website: form.website, t: openedAt })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return setDone(true);
      if (res.status === 422 && data.fields) return setFieldErrors(data.fields);
      setError(res.status === 404 ? 'This referral link is not active. Please ask for a new one.' : data.error || 'Something went wrong. Please try again.');
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally { setBusy(false); }
  }

  const fe = (k: string) => fieldErrors[k] && <p className="mt-1 text-xs font-normal text-red-700">{fieldErrors[k]}</p>;

  return (
    <div className="mx-auto min-h-screen max-w-md px-5 py-10">
      <div className="mb-8 flex items-center gap-3"><span className="rounded-xl bg-brand-blue p-2.5 text-white"><Wrench size={20} /></span><b>Window Tune-Up Co.</b></div>
      {done ? (
        <div className="surface p-8 text-center">
          <span className="mx-auto mb-4 inline-flex rounded-full bg-emerald-50 p-3 text-emerald-700"><CheckCircle2 size={26} /></span>
          <h1 className="text-2xl font-bold">Got it, thank you.</h1>
          <p className="mt-2 text-slate-500">We'll call you within a couple of business days to talk about your windows.</p>
        </div>
      ) : (
        <>
          {info?.first && <p className="mb-2 inline-block rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-brand-blue">Referred by {info.first}</p>}
          <h1 className="text-3xl font-bold tracking-tight">{copy.h}</h1>
          <p className="mt-2 text-slate-500">{copy.p}</p>
          <p className="mt-1 text-sm text-slate-500">Leave your details and Window Tune-Up Co. will reach out. No account needed.</p>
          <form onSubmit={submit} className="surface mt-6 space-y-4 p-6">
            <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px]" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
            <label className="block text-sm font-semibold">Your name<input className="field" required autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />{fe('name')}</label>
            <label className="block text-sm font-semibold">Your cell phone<input className="field" required type="tel" inputMode="tel" autoComplete="tel" placeholder="(780) 555-0123" value={form.phone} onChange={(e) => setForm({ ...form, phone: formatPhone(e.target.value) })} />{fe('phone')}</label>
            <label className="block text-sm font-semibold">Your email <span className="font-normal text-slate-400">(optional)</span><input className="field" type="email" inputMode="email" autoComplete="off" placeholder="name@example.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />{fe('email')}</label>
            <div className="block text-sm font-semibold"><label htmlFor="pub-address">Property address</label><AddressInput id="pub-address" value={form.address} onChange={(address) => setForm({ ...form, address })} placeholder="Start typing the street address" />{fe('address')}</div>
            <label className="block text-sm font-semibold">What's going on with your windows or doors? <span className="font-normal text-slate-400">(optional)</span><textarea className="field min-h-20 resize-y" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Foggy glass, drafts, won't lock…" /></label>
            <label className="flex items-start gap-2 text-sm font-normal"><input type="checkbox" className="mt-1 h-4 w-4" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span>I agree Window Tune-Up Co. can contact me by phone, text or email about my windows.</span></label>
            {fe('consent')}
            {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
            <button className="btn-primary w-full" disabled={busy}>{busy ? 'Sending…' : 'Send my details'} <Send size={16} /></button>
          </form>
        </>
      )}
    </div>
  );
}
