import { useEffect, useState } from 'react';
import { Award } from 'lucide-react';
import { BonusRule, supabase } from '../lib/supabase';

const money = (n: number) => new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(n);

/** Active bonus rules and the partner's progress toward the next tier. Hidden when no bonuses are running. */
export default function BonusProgress() {
  const [rules, setRules] = useState<BonusRule[]>([]);
  const [sold, setSold] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [{ data: r }, { data: c }] = await Promise.all([
        supabase.from('partner_bonus_rules').select('id,kind,label,amount,threshold').eq('active', true),
        supabase.rpc('my_sold_count')
      ]);
      if (!alive) return;
      setRules(((r ?? []) as BonusRule[]).map((x) => ({ ...x, amount: Number(x.amount) })));
      setSold(typeof c === 'number' ? c : 0);
    })();
    return () => { alive = false; };
  }, []);

  if (!rules.length || sold === null) return null;
  const inspection = rules.filter((r) => r.kind === 'inspection');
  const tiers = rules.filter((r) => r.kind === 'milestone' && r.threshold).sort((a, b) => (a.threshold ?? 0) - (b.threshold ?? 0));
  const reached = tiers.filter((t) => sold >= (t.threshold ?? 0));
  const next = tiers.find((t) => sold < (t.threshold ?? 0));
  const prevAt = reached.length ? reached[reached.length - 1].threshold ?? 0 : 0;
  const pct = next ? Math.round(((sold - prevAt) / ((next.threshold ?? 1) - prevAt)) * 100) : 100;

  return (
    <section className="surface p-6">
      <div className="mb-3 flex items-center gap-2"><Award className="text-brand-blue" /><h2 className="text-lg font-bold">Bonuses</h2></div>
      {inspection.map((r) => <p key={r.id} className="mb-2 text-sm text-slate-600"><b>{money(r.amount)}</b> {r.label.toLowerCase().includes('bonus') ? r.label.toLowerCase() : `${r.label} bonus`} for every referral that books an inspection.</p>)}
      {tiers.length > 0 && (
        <div className="mt-2">
          <div className="flex items-baseline justify-between text-sm"><span className="font-semibold">{reached.length ? `${reached[reached.length - 1].label} partner` : 'Getting started'}</span><span className="text-slate-500">{sold} sold job{sold === 1 ? '' : 's'}</span></div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><div className="h-full rounded-full bg-brand-blue" style={{ width: `${Math.max(4, Math.min(100, pct))}%` }} /></div>
          <p className="mt-2 text-sm text-slate-600">{next ? <>{(next.threshold ?? 0) - sold} more sold job{(next.threshold ?? 0) - sold === 1 ? '' : 's'} to <b>{next.label}</b> and a <b>{money(next.amount)}</b> bonus.</> : <>You've reached the top tier. Thank you!</>}</p>
          <ul className="mt-3 flex flex-wrap gap-2">{tiers.map((t) => <li key={t.id} className={`rounded-full px-3 py-1 text-xs font-semibold ${sold >= (t.threshold ?? 0) ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{t.label}: {t.threshold} sold · {money(t.amount)}</li>)}</ul>
        </div>
      )}
    </section>
  );
}
