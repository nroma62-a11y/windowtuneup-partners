import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { supabase } from '../lib/supabase';

/* partners add photos of the job (the window, the damage, the opening); they land on the job in the CRM */
export default function ReferralPhotos({ referralId }: { referralId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  async function load() {
    const { data } = await supabase.storage.from('lead-photos').list(`referrals/${referralId}`, { limit: 100 });
    setCount((data || []).filter(f => f.name && !f.name.startsWith('.')).length);
  }
  useEffect(() => { load(); }, [referralId]);

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const files: File[] = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    setError('');
    let done = 0;
    for (const [i, f] of files.entries()) {
      if (!f.type.startsWith('image/')) continue;
      if (f.size > 15 * 1024 * 1024) { setError(`${f.name} is over 15 MB`); continue; }
      setBusy(`Uploading ${i + 1} of ${files.length}…`);
      const ext = (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      const path = `referrals/${referralId}/${Date.now()}-${i}.${ext}`;
      const up = await supabase.storage.from('lead-photos').upload(path, f, { contentType: f.type });
      if (up.error) { setError(up.error.message); continue; }
      const { error: re } = await supabase.rpc('partner_attach_photo', { p_referral_id: referralId, p_path: path });
      if (re) { setError(re.message); continue; }
      done++;
    }
    setBusy('');
    if (done) await load();
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
      <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={pick} />
      <button type="button" disabled={!!busy} onClick={() => input.current?.click()}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
        <Camera size={14} /> {busy || 'Add photos'}
      </button>
      {count ? <span className="text-xs text-slate-500">{count} photo{count === 1 ? '' : 's'} sent</span> : <span className="text-xs text-slate-400">Photos of the window or door help us quote faster</span>}
      {error && <span className="w-full text-xs text-red-600">{error}</span>}
    </div>
  );
}
