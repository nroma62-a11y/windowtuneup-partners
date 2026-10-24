-- Run LAST, after schema-pay-on-complete.sql. Found by Supabase's security check:
-- Supabase grants EXECUTE on new functions to the signed-out ("anon") and signed-in ("authenticated")
-- roles by default, and "revoke ... from public" does not remove that. The admin functions already
-- refuse non-admins, but these changes close every unnecessary way in.

alter function public.lock_job_commission() set search_path = public;

-- Signed-out visitors may call none of these.
revoke execute on function public.cancel_referral(uuid, text) from anon;
revoke execute on function public.clear_must_change_password() from anon;
revoke execute on function public.complete_referral_and_mark_paid(uuid, text) from anon;
revoke execute on function public.current_partner_role() from anon;
revoke execute on function public.mark_payout_paid(uuid, text) from anon;
revoke execute on function public.mark_referral_purchased(uuid, numeric, text) from anon;
revoke execute on function public.reopen_referral(uuid) from anon;
revoke execute on function public.resolve_duplicate(uuid, text) from anon;

-- Internal helpers used only by other database functions. Nobody should call them directly
-- (commission_for would let anyone look up a partner's commission rate by their ID).
revoke execute on function public.commission_for(uuid, numeric) from anon, authenticated;
revoke execute on function public.flag_duplicate_referral() from anon, authenticated;
