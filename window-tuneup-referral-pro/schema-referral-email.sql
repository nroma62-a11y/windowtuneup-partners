-- Optional homeowner email on a referral. Run after schema-duplicates.sql and BEFORE schema-hardening.sql.
-- Also teaches the duplicate rule to match on email (same email = same customer).

alter table public.referrals add column if not exists prospect_email text
  check (prospect_email is null or (length(prospect_email) <= 254 and prospect_email ~* '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$'));

create or replace function public.flag_duplicate_referral() returns trigger
language plpgsql security definer set search_path = public
as $$
declare v_digits text; v_addr text; v_email text; v_original uuid;
begin
  new.duplicate_of := null;          -- never trust values sent by the client
  new.duplicate_resolution := null;
  v_digits := regexp_replace(coalesce(new.prospect_phone, ''), '\D', '', 'g');
  if length(v_digits) = 11 and left(v_digits, 1) = '1' then v_digits := substr(v_digits, 2); end if;
  v_addr := regexp_replace(lower(coalesce(new.property_address, '')), '[^a-z0-9]', '', 'g');
  v_email := lower(btrim(coalesce(new.prospect_email, '')));

  select r.id into v_original from public.referrals r
  where r.duplicate_of is null
    and r.status::text <> 'cancelled'
    and r.created_at > now() - interval '90 days'
    and ( (length(v_digits) = 10 and right(regexp_replace(coalesce(r.prospect_phone, ''), '\D', '', 'g'), 10) = v_digits)
       or (length(v_addr) >= 8 and regexp_replace(lower(coalesce(r.property_address, '')), '[^a-z0-9]', '', 'g') = v_addr)
       or (v_email <> '' and lower(btrim(coalesce(r.prospect_email, ''))) = v_email) )
  order by r.created_at asc limit 1;

  new.duplicate_of := v_original;
  return new;
end $$;
