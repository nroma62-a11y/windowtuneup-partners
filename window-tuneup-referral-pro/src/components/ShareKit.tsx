import { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Mail, MessageSquare, Printer, QrCode, Share2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Partner, PartnerType } from '../lib/supabase';

type Template = { id: string; title: string; channel: 'text' | 'email'; subject?: string; body: (link: string, first: string) => string };

const COMMON: Template[] = [
  { id: 'text-short', title: 'Short text', channel: 'text', body: (l) => `If you've got foggy glass, drafty windows or a door that sticks, my window guy Roman at Window Tune-Up fixes them without replacing the whole window. Saves a lot of money. You can book here: ${l}` },
  { id: 'email', title: 'Email intro', channel: 'email', subject: 'Window repair guy I recommend', body: (l, f) => `Hi,\n\nYou mentioned your windows were giving you trouble. Window Tune-Up Co. repairs foggy glass, drafts, broken hardware and sticky doors, usually for a fraction of the cost of new windows. They're local to Edmonton and easy to deal with.\n\nYou can send them your details here and they'll reach out: ${l}\n\nCheers,\n${f}` }
];
const BY_TYPE: Partial<Record<PartnerType, Template[]>> = {
  realtor: [{ id: 'realtor', title: 'Pre-listing / inspection', channel: 'text', body: (l) => `Before listing (or after an inspection report flags windows), Window Tune-Up can fix foggy units, seals and hardware fast without full replacement. Buyers notice. Send them the details here: ${l}` }],
  contractor: [{ id: 'contractor', title: 'On the job site', channel: 'text', body: (l) => `Windows aren't my thing, but I trust Window Tune-Up Co. for foggy glass, drafts and broken hardware. They repair instead of replace. Send your info here and Roman will call you: ${l}` }],
  property_manager: [{ id: 'pm', title: 'For owners / tenants', channel: 'text', body: (l) => `For window and patio door issues in your units (fogged glass, drafts, locks, rollers), Window Tune-Up Co. handles repairs quickly and affordably. Submit the unit details here: ${l}` }],
  customer: [{ id: 'customer', title: 'From a happy customer', channel: 'text', body: (l) => `Window Tune-Up fixed our windows and it cost way less than replacing them. Really happy with it. If yours need work, send your info here and they'll reach out: ${l}` }]
};

/** Ready-to-send messages with the partner's link filled in, plus a printable QR card. */
export default function ShareKit({ partner, shareUrl }: { partner: Partner; shareUrl: string }) {
  const first = partner.name.split(/\s+/)[0] || partner.name;
  const templates = useMemo(() => [...(BY_TYPE[partner.partner_type ?? 'other'] ?? []), ...COMMON], [partner.partner_type]);
  const [copied, setCopied] = useState('');
  const [note, setNote] = useState('');

  async function copy(id: string, text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(id); setTimeout(() => setCopied(''), 1800); }
    catch { setNote('Copy failed. Press and hold the text to copy it.'); }
  }
  async function share(text: string, title: string) {
    if (navigator.share) { try { await navigator.share({ title, text }); } catch { /* user closed the share sheet */ } }
    else copy('share', text);
  }
  const smsHref = (t: string) => `sms:?&body=${encodeURIComponent(t)}`;
  const mailHref = (t: Template) => `mailto:?subject=${encodeURIComponent(t.subject ?? '')}&body=${encodeURIComponent(t.body(shareUrl, first))}`;

  function printCard() {
    const svg = document.getElementById('share-qr')?.outerHTML ?? '';
    const w = window.open('', '_blank', 'width=760,height=900');
    if (!w) { setNote('Allow pop-ups to print your card.'); return; }
    const card = `<div class="card"><div class="brand">Window Tune-Up Co.</div><h1>Foggy glass? Drafty windows? Sticky doors?</h1><p>We repair windows and doors for a fraction of the cost of replacing them.</p>${svg}<p class="scan">Scan to send your details. We'll call you.</p><p class="by">Referred by ${escapeHtml(partner.name)}</p></div>`;
    w.document.write(`<!doctype html><html><head><title>Referral card</title><style>body{font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;margin:0;padding:24px}.sheet{display:grid;grid-template-columns:repeat(2,3.5in);gap:.25in;justify-content:center}.card{width:3.5in;min-height:5in;box-sizing:border-box;border:1px dashed #bbb;border-radius:10px;padding:18px;text-align:center}.brand{font-weight:800;color:#007BFF}h1{font-size:17px;margin:10px 0 6px}p{font-size:12px;color:#333;margin:6px 0}.scan{font-weight:700}.by{color:#666}svg{width:150px;height:150px;margin:8px auto;display:block}@media print{body{padding:0}}</style></head><body><div class="sheet">${card}${card}${card}${card}</div><script>window.onload=()=>{window.print()}<\/script></body></html>`);
    w.document.close();
  }

  return (
    <section className="surface p-6">
      <div className="mb-4 flex items-center gap-2"><Share2 className="text-brand-blue" /><h2 className="text-lg font-bold">Share kit</h2></div>
      <p className="mb-3 text-sm text-slate-500">Your link credits every referral to you. Send one of these messages, or show your QR code.</p>
      <div className="flex gap-2 rounded-xl bg-slate-50 p-2"><p className="min-w-0 flex-1 self-center truncate px-2 text-sm font-medium">{shareUrl}</p><button className="btn-primary !px-3" onClick={() => copy('link', shareUrl)}>{copied === 'link' ? <Check size={16} /> : <Copy size={16} />} {copied === 'link' ? 'Copied' : 'Copy'}</button></div>

      <div className="mt-4 space-y-3">
        {templates.map((t) => {
          const text = t.body(shareUrl, first);
          return (
            <div key={t.id} className="rounded-xl border border-slate-100 p-3">
              <p className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">{t.title}</p>
              <p className="whitespace-pre-line text-sm text-slate-700">{text}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button className="btn-secondary !py-2 text-xs" onClick={() => copy(t.id, text)}>{copied === t.id ? <Check size={14} /> : <Copy size={14} />} {copied === t.id ? 'Copied' : 'Copy'}</button>
                {t.channel === 'text'
                  ? <a className="btn-secondary !py-2 text-xs" href={smsHref(text)}><MessageSquare size={14} /> Text it</a>
                  : <a className="btn-secondary !py-2 text-xs" href={mailHref(t)}><Mail size={14} /> Email it</a>}
                <button className="btn-secondary !py-2 text-xs" onClick={() => share(text, 'Window Tune-Up Co.')}><Share2 size={14} /> Share</button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-5 flex flex-col items-center rounded-2xl border border-slate-100 p-5">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><QrCode size={16} className="text-brand-blue" /> Your QR code</div>
        <QRCodeSVG id="share-qr" value={shareUrl} size={156} level="H" includeMargin />
        <p className="mt-2 text-xs text-slate-400">Let a homeowner scan it from your phone</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button className="btn-secondary !py-2 text-xs" onClick={printCard}><Printer size={14} /> Print QR cards</button>
          <button className="btn-secondary !py-2 text-xs" onClick={() => window.open(shareUrl, '_blank', 'noopener,noreferrer')}><ExternalLink size={14} /> Preview your page</button>
        </div>
      </div>
      {note && <p role="status" className="mt-3 rounded-xl bg-blue-50 p-3 text-sm text-blue-800">{note}</p>}
    </section>
  );
}

function escapeHtml(s: string) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string)); }
