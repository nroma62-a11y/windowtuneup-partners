-- Partner portal features: payout details, notification preferences, partner type, partner-facing
-- notes, bonuses/tiers, and an outbox that sends partners status and payout messages.
-- Run after schema-hardening.sql. Safe to re-run.

-- 1) Partner settings (partners fill these in from the portal).
alter table public.partners add column if not exists partner_type text not null default 'other';
alter table public.partners add column if not exists payout_method text;
alter table public.partners add column if not exists payout_details text;
alter table public.partners add column if not exists payout_gift_store text;
alter table public.partners add column if not exists notify_email boolean not null default true;
alter table public.partners add column if not exists notify_sms boolean not null default false;
alter table public.partners drop constraint if exists partners_partner_type_check;
alter table public.partners add constraint partners_partner_type_check
  check (partner_type in ('realtor','contractor','property_manager','customer','other'));
alter table public.partners drop constraint if exists partners_payout_method_check;
alter table public.partners add constraint partners_payout_method_check
  check (payout_method is null or payout_method in ('etransfer','giftcard'));
alter table public.partners drop constraint if exists partners_payout_gift_store_check;
alter table public.partners add constraint partners_payout_gift_store_check
  check (payout_gift_store is null or payout_gift_store in ('amazon','home_depot','canadian_tire','tim_hortons','visa'));
alter table public.partners drop constraint if exists partners_payout_details_len;
alter table public.partners add constraint partners_payout_details_len
  check (payout_details is null or length(payout_details) <= 300);

-- Partners can't update their own row (by design), so settings go through this narrow function.
create or replace function public.update_my_partner_settings(
  p_partner_type text, p_payout_method text, p_payout_details text, p_gift_store text, p_notify_email boolean, p_notify_sms boolean)
returns void language plpgsql security definer set search_path = public
as $$
declare v_email text := lower(nullif(btrim(coalesce(p_payout_details, '')), ''));
begin
  if auth.uid() is null or public.current_partner_role() is null then raise exception 'Sign in required'; end if;
  if p_payout_method is not null and p_payout_method <> '' then
    if p_payout_method not in ('etransfer','giftcard') then raise exception 'Choose e-Transfer or gift card.'; end if;
    if v_email is null or v_email !~* '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' then
      raise exception '%', case when p_payout_method = 'etransfer' then 'Enter the email you receive e-Transfers at.' else 'Enter the email we should send your gift cards to.' end;
    end if;
  end if;
  update public.partners set
    partner_type = coalesce(p_partner_type, partner_type),
    payout_method = nullif(p_payout_method, ''),
    payout_details = case when nullif(p_payout_method, '') is null then null else left(v_email, 300) end,
    payout_gift_store = case when p_payout_method = 'giftcard' then coalesce(nullif(p_gift_store, ''), 'amazon') else null end,
    notify_email = coalesce(p_notify_email, true),
    notify_sms = coalesce(p_notify_sms, false)
  where id = auth.uid();
end $$;
drop function if exists public.update_my_partner_settings(text, text, text, boolean, boolean);
revoke all on function public.update_my_partner_settings(text, text, text, text, boolean, boolean) from public, anon;
grant execute on function public.update_my_partner_settings(text, text, text, text, boolean, boolean) to authenticated;

-- 2) A short note the partner can see on a referral (set from the CRM), e.g. why a job didn't go ahead.
alter table public.referrals add column if not exists partner_note text;
alter table public.referrals drop constraint if exists referrals_partner_note_len;
alter table public.referrals add constraint referrals_partner_note_len check (partner_note is null or length(partner_note) <= 300);

-- 3) Bonuses and tiers. Rules are set from the CRM; bonuses are paid through the normal payouts ledger.
--    inspection: a flat bonus once a referral reaches the inspection stage (or further)
--    milestone:  a one-time bonus when the partner's sold jobs reach `threshold`; `label` is the tier name
create table if not exists public.partner_bonus_rules (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('inspection','milestone')),
  label text not null check (length(label) between 1 and 40),
  amount numeric(10,2) not null check (amount > 0),
  threshold int check (threshold is null or threshold between 1 and 1000),
  active boolean not null default false,
  created_at timestamptz not null default now(),
  check ((kind = 'milestone') = (threshold is not null))
);
alter table public.partner_bonus_rules enable row level security;
drop policy if exists "admins manage bonus rules" on public.partner_bonus_rules;
create policy "admins manage bonus rules" on public.partner_bonus_rules for all to authenticated
using (public.current_partner_role() = 'admin') with check (public.current_partner_role() = 'admin');
drop policy if exists "partners read active bonus rules" on public.partner_bonus_rules;
create policy "partners read active bonus rules" on public.partner_bonus_rules for select to authenticated
using (active and public.current_partner_role() is not null);

insert into public.partner_bonus_rules (kind, label, amount, threshold, active)
select * from (values ('inspection','Inspection bonus',20::numeric,null::int,false),
                      ('milestone','Silver',50,3,false),
                      ('milestone','Gold',150,10,false)) v
where not exists (select 1 from public.partner_bonus_rules);

-- Bonus payouts keep referral_id NULL so the existing "one commission per referral" checks are untouched.
alter table public.payouts add column if not exists kind text not null default 'commission';
alter table public.payouts drop constraint if exists payouts_kind_check;
alter table public.payouts add constraint payouts_kind_check check (kind in ('commission','bonus'));
alter table public.payouts add column if not exists bonus_rule_id uuid references public.partner_bonus_rules(id) on delete set null;
-- No foreign key on purpose: a second payouts→referrals link would make existing API joins ambiguous.
alter table public.payouts add column if not exists bonus_referral_id uuid;
alter table public.payouts add column if not exists note text;
create unique index if not exists payouts_bonus_once_per_referral on public.payouts(bonus_rule_id, bonus_referral_id)
  where kind = 'bonus' and bonus_referral_id is not null;
create unique index if not exists payouts_milestone_once on public.payouts(partner_id, bonus_rule_id)
  where kind = 'bonus' and bonus_referral_id is null;

-- Counts toward tiers: sold jobs that aren't duplicates (or where the duplicate credit went to this partner).
create or replace function public.partner_sold_count(p_partner_id uuid)
returns int language sql stable security definer set search_path = public
as $$
  select count(*)::int from public.referrals
  where partner_id = p_partner_id and status::text in ('purchased','completed','closed')
    and (duplicate_of is null or duplicate_resolution in ('credited_new','promoted'))
$$;
revoke all on function public.partner_sold_count(uuid) from public, anon, authenticated;

-- Partners see their own sold-job count for the tier progress bar.
create or replace function public.my_sold_count()
returns int language sql stable security definer set search_path = public
as $$ select public.partner_sold_count(auth.uid()) $$;
revoke all on function public.my_sold_count() from public, anon;
grant execute on function public.my_sold_count() to authenticated;

create or replace function public.referrals_award_bonuses()
returns trigger language plpgsql security definer set search_path = public
as $$
declare r record; v_count int; v_role text; v_awarded numeric := 0; v_id uuid;
begin
  if new.status is not distinct from old.status then return new; end if;
  select role::text into v_role from partners where id = new.partner_id;
  if v_role is distinct from 'partner' then return new; end if;
  if new.duplicate_of is not null and coalesce(new.duplicate_resolution, '') not in ('credited_new','promoted') then return new; end if;

  -- Inspection bonus: first time the referral reaches inspection or any later stage
  if new.status::text in ('inspection_scheduled','quoted','purchased','completed','closed') then
    for r in select * from partner_bonus_rules where kind = 'inspection' and active loop
      insert into payouts(partner_id, amount, status, kind, bonus_rule_id, bonus_referral_id, note, reference)
      values (new.partner_id, r.amount, 'pending', 'bonus', r.id, new.id, r.label || ': ' || new.prospect_name, 'BONUS')
      on conflict do nothing returning id into v_id;
      if v_id is not null then v_awarded := v_awarded + r.amount; v_id := null; end if;
    end loop;
  end if;

  -- Milestone (tier) bonuses: when sold-job count reaches a threshold
  if new.status::text in ('purchased','completed','closed') then
    v_count := partner_sold_count(new.partner_id);
    for r in select * from partner_bonus_rules where kind = 'milestone' and active and threshold <= v_count order by threshold loop
      insert into payouts(partner_id, amount, status, kind, bonus_rule_id, note, reference)
      values (new.partner_id, r.amount, 'pending', 'bonus', r.id, format('%s tier bonus (%s sold jobs)', r.label, r.threshold), 'BONUS')
      on conflict do nothing returning id into v_id;
      if v_id is not null then v_awarded := v_awarded + r.amount; v_id := null; end if;
    end loop;
  end if;

  if v_awarded > 0 then
    update partners set pending_payout = pending_payout + v_awarded where id = new.partner_id;
  end if;
  return new;
exception when others then
  raise warning 'referrals_award_bonuses failed: %', sqlerrm;  -- never block a stage change over a bonus
  return new;
end $$;
drop trigger if exists referrals_award_bonuses on public.referrals;
create trigger referrals_award_bonuses after update of status on public.referrals
for each row execute function public.referrals_award_bonuses();

-- 4) Notification outbox. Rows are queued by triggers and sent by the partner-notify edge function.
create table if not exists public.partner_notifications (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners(id) on delete cascade,
  referral_id uuid,   -- plain ids (no foreign keys) so this log never changes how referrals and payouts join in the API
  payout_id uuid,
  kind text not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  channels text,
  error text
);
create unique index if not exists partner_notifications_once_per_status on public.partner_notifications(referral_id, kind)
  where referral_id is not null and payout_id is null;
create unique index if not exists partner_notifications_once_per_payout on public.partner_notifications(payout_id, kind)
  where payout_id is not null;
alter table public.partner_notifications enable row level security;
drop policy if exists "admins read notifications" on public.partner_notifications;
create policy "admins read notifications" on public.partner_notifications for select to authenticated
using (public.current_partner_role() = 'admin');

create or replace function public.partner_notifications_dispatch()
returns trigger language plpgsql security definer set search_path = public, extensions
as $$
begin
  perform net.http_post(
    url := 'https://yfcsosaiwwbinnizcvlj.supabase.co/functions/v1/partner-notify',
    body := jsonb_build_object('id', new.id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 10000);
  return new;
exception when others then
  raise warning 'partner notification dispatch failed: %', sqlerrm;
  return new;
end $$;
drop trigger if exists partner_notifications_dispatch on public.partner_notifications;
create trigger partner_notifications_dispatch after insert on public.partner_notifications
for each row execute function public.partner_notifications_dispatch();

create or replace function public.referrals_queue_partner_notice()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_role text;
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.status::text not in ('contacted','inspection_scheduled','quoted','purchased','cancelled') then return new; end if;
  select role::text into v_role from partners where id = new.partner_id;
  if v_role is distinct from 'partner' then return new; end if;
  if new.duplicate_of is not null and coalesce(new.duplicate_resolution, '') not in ('credited_new','promoted') then return new; end if;
  insert into partner_notifications(partner_id, referral_id, kind)
  values (new.partner_id, new.id, 'status_' || new.status::text) on conflict do nothing;
  return new;
exception when others then
  raise warning 'referrals_queue_partner_notice failed: %', sqlerrm;
  return new;
end $$;
drop trigger if exists referrals_queue_partner_notice on public.referrals;
create trigger referrals_queue_partner_notice after update of status on public.referrals
for each row execute function public.referrals_queue_partner_notice();

create or replace function public.payouts_queue_partner_notice()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_role text; v_kind text;
begin
  select role::text into v_role from partners where id = new.partner_id;
  if v_role is distinct from 'partner' then return new; end if;
  if tg_op = 'INSERT' and new.status = 'pending' then
    v_kind := case when new.kind = 'bonus' then 'bonus_earned' else 'commission_pending' end;
  elsif tg_op = 'UPDATE' and new.status = 'paid' and old.status is distinct from 'paid' then
    v_kind := 'payout_paid';
  else
    return new;
  end if;
  insert into partner_notifications(partner_id, referral_id, payout_id, kind)
  values (new.partner_id, coalesce(new.referral_id, new.bonus_referral_id), new.id, v_kind) on conflict do nothing;
  return new;
exception when others then
  raise warning 'payouts_queue_partner_notice failed: %', sqlerrm;
  return new;
end $$;
drop trigger if exists payouts_queue_partner_notice on public.payouts;
create trigger payouts_queue_partner_notice after insert or update of status on public.payouts
for each row execute function public.payouts_queue_partner_notice();

-- Trigger functions are never called directly.
revoke all on function public.referrals_award_bonuses() from public, anon, authenticated;
revoke all on function public.partner_notifications_dispatch() from public, anon, authenticated;
revoke all on function public.referrals_queue_partner_notice() from public, anon, authenticated;
revoke all on function public.payouts_queue_partner_notice() from public, anon, authenticated;

-- 5) Per-job commission. Before a job is sold, admins set referrals.commission_type / commission_value
--    (the existing lock_job_commission trigger locks them once sold). After the sale, while the commission
--    is still unpaid, this function changes the pending amount and keeps the partner's balance in step.
create or replace function public.adjust_pending_commission(p_referral_id uuid, p_amount numeric)
returns void language plpgsql security definer set search_path = public
as $$
declare v_payout uuid; v_old numeric; v_partner uuid; v_lead uuid;
begin
  if auth.uid() is null or public.current_partner_role() <> 'admin' then raise exception 'Admin role required'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter an amount above $0.'; end if;
  select id, amount, partner_id into v_payout, v_old, v_partner from payouts
   where referral_id = p_referral_id and kind = 'commission' and status = 'pending' for update;
  if v_payout is null then raise exception 'This job has no unpaid commission to change.'; end if;
  update payouts set amount = round(p_amount, 2) where id = v_payout;
  update partners set pending_payout = greatest(0, pending_payout - v_old + round(p_amount, 2)) where id = v_partner;
  update referrals set commission_amount = round(p_amount, 2), updated_at = now() where id = p_referral_id;
  select id into v_lead from leads where referral_id = p_referral_id limit 1;
  if v_lead is not null then
    insert into lead_activities(lead_id, kind, body) values (v_lead, 'system',
      format('Partner commission changed from %s to %s', to_char(v_old, 'FM$999,999,990.00'), to_char(round(p_amount, 2), 'FM$999,999,990.00')));
  end if;
end $$;
revoke all on function public.adjust_pending_commission(uuid, numeric) from public, anon;
grant execute on function public.adjust_pending_commission(uuid, numeric) to authenticated;
