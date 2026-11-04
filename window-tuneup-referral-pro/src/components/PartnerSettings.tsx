import { FormEvent, useState } from 'react';
import { Bell, Settings, Wallet } from 'lucide-react';
import { GiftStore, Partner, PartnerType, PayoutMethod, giftStoreLabel, partnerTypeLabel, supabase } from '../lib/supabase';

// Texting partners needs Twilio set up in Supabase; until then the option stays hidden.
const SMS_ENABLED = String(import.meta.env.VITE_PARTNER_SMS || '').toLowerCase() === 'on';

type Props = { partner: Partner; onSaved: (changes: Partial<Partner>) => void };

/** Partner's own settings: how they're paid, how they hear about updates, and what kind of partner they are. */
export default function PartnerSettings({ partner, onSaved }: Props) {
  const [type, setType] = useState<PartnerType>(partner.partner_type ?? 'other');
  const [method, setMethod] = useState<PayoutMethod | ''>(partner.payout_method ?? '');
  const [details, setDetails] = useState(partner.payout_details ?? partner.email ?? '');
  const [store, setStore] = useState<GiftStore>(partner.payout_gift_store ?? 'amazon');
  const [notifyEmail, setNotifyEmail] = useState(partner.notify_email !== false);
  const [notifySms, setNotifySms] = useState(!!partner.notify_sms);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault(); setMsg(null); setBusy(true);
    const payoutDetails = method ? details.trim().toLowerCase() || null : null;
    const { error } = await supabase.rpc('update_my_partner_settings', {
      p_partner_type: type, p_payout_method: method || null, p_payout_details: payoutDetails, p_gift_store: method === 'giftcard' ? store : null,
      p_notify_email: notifyEmail, p_notify_sms: SMS_ENABLED ? notifySms : false
    });
    setBusy(false);
    if (error) { setMsg({ ok: false, text: error.message }); return; }
    onSaved({ partner_type: type, payout_method: method || null, payout_details: payoutDetails, payout_gift_store: method === 'giftcard' ? store : null, notify_email: notifyEmail, notify_sms: SMS_ENABLED ? notifySms : false });
    setMsg({ ok: true, text: 'Settings saved.' });
  }

  return (
    <section id="settings" className="surface p-6">
      <div className="mb-4 flex items-center gap-2"><Settings className="text-brand-blue" /><h2 className="text-lg font-bold">Settings</h2></div>
      <form onSubmit={save} className="grid gap-6 md:grid-cols-3">
        <fieldset className="space-y-3">
          <legend className="mb-2 flex items-center gap-2 text-sm font-bold"><Wallet size={16} /> How you get paid</legend>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Payout method">
            {([['etransfer', 'Interac e-Transfer'], ['giftcard', 'Gift card']] as const).map(([k, label]) => (
              <button type="button" key={k} role="radio" aria-checked={method === k} onClick={() => setMethod(k)} className={`rounded-xl border px-3 py-2.5 text-sm font-semibold ${method === k ? 'border-brand-blue bg-blue-50 text-brand-blue' : 'border-slate-200 text-slate-600'}`}>{label}</button>
            ))}
          </div>
          {method && <label className="block text-sm font-semibold">{method === 'etransfer' ? 'e-Transfer email' : 'Send gift cards to'}<input className="field" type="email" inputMode="email" required value={details} onChange={(e) => setDetails(e.target.value)} placeholder="you@example.com" /></label>}
          {method === 'giftcard' && <label className="block text-sm font-semibold">Gift card from<select className="field" value={store} onChange={(e) => setStore(e.target.value as GiftStore)}>{(Object.keys(giftStoreLabel) as GiftStore[]).map((k) => <option key={k} value={k}>{giftStoreLabel[k]}</option>)}</select></label>}
          {!method && <p className="text-sm text-amber-700">Choose how you'd like to be paid so we can send your commissions.</p>}
        </fieldset>
        <fieldset className="space-y-3">
          <legend className="mb-2 flex items-center gap-2 text-sm font-bold"><Bell size={16} /> Updates on your referrals</legend>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={notifyEmail} onChange={(e) => setNotifyEmail(e.target.checked)} /><span>Email me when a referral moves forward, a job sells, or a payout is sent{partner.email ? <span className="block text-xs text-slate-500">to {partner.email}</span> : null}</span></label>
          {SMS_ENABLED && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={notifySms} onChange={(e) => setNotifySms(e.target.checked)} disabled={!partner.phone} /><span>Text me the same updates{partner.phone ? <span className="block text-xs text-slate-500">to {partner.phone}. Reply STOP any time to opt out.</span> : <span className="block text-xs text-slate-500">Ask us to add your cell number first.</span>}</span></label>}
        </fieldset>
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-bold">I mostly refer as a</legend>
          <select className="field" value={type} onChange={(e) => setType(e.target.value as PartnerType)} aria-label="Partner type">
            {(Object.keys(partnerTypeLabel) as PartnerType[]).map((k) => <option key={k} value={k}>{partnerTypeLabel[k]}</option>)}
          </select>
          <p className="text-xs text-slate-500">This tailors your share messages and the page homeowners see when they open your link.</p>
        </fieldset>
        <div className="md:col-span-3 flex flex-wrap items-center gap-3">
          <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button>
          {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-700'}`}>{msg.text}</p>}
        </div>
      </form>
    </section>
  );
}
