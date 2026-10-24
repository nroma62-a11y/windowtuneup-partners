-- Admins can delete a lead (junk, spam, test entries). Run before schema-hardening.sql.
--
-- Rules, enforced in the database:
--   * Admin only. Partners cannot delete anything.
--   * Sold or completed jobs cannot be deleted (they carry payout records). If a sale fell
--     through, cancel it first (that removes the pending commission), then delete if you want.
--   * A lead that has duplicate submissions attached is protected: resolve or delete those first.
--   * Every deletion is recorded in referral_deletions (who, when, why, and a full copy of the
--     lead), readable by admins only. Payout records for a cancelled sale are kept.

create table if not exists public.referral_deletions (
  id uuid primary key default gen_random_uuid(),
  referral_id uuid not null,
  deleted_by uuid references public.partners(id) on delete set null,
  deleted_at timestamptz not null default now(),
  reason text,
  snapshot jsonb not null
);
alter table public.referral_deletions enable row level security;
drop policy if exists "admins read deletion log" on public.referral_deletions;
create policy "admins read deletion log" on public.referral_deletions for select to authenticated
using (public.current_partner_role() = 'admin');

create or replace function public.delete_referral(p_referral_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public
as $$
declare v public.referrals; n int;
begin
  if auth.uid() is null or public.current_partner_role() <> 'admin' then
    raise exception 'Admin role required';
  end if;
  select * into v from public.referrals where id = p_referral_id for update;
  if not found then raise exception 'Referral not found'; end if;
  if v.status::text in ('purchased', 'completed', 'closed') then
    raise exception 'Sold and completed jobs have payout records and cannot be deleted. If a sale fell through, cancel it first.';
  end if;
  select count(*) into n from public.referrals where duplicate_of = p_referral_id;
  if n > 0 then
    raise exception 'This lead has % duplicate submission(s) attached. Resolve or delete those in the duplicates queue first.', n;
  end if;
  insert into public.referral_deletions(referral_id, deleted_by, reason, snapshot)
    values (v.id, auth.uid(), nullif(btrim(p_reason), ''), to_jsonb(v));
  delete from public.referrals where id = p_referral_id;
end $$;
revoke all on function public.delete_referral(uuid, text) from public;
revoke execute on function public.delete_referral(uuid, text) from anon;
grant execute on function public.delete_referral(uuid, text) to authenticated;
