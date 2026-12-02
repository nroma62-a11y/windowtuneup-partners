import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(url && anonKey && !url.includes('YOUR_PROJECT'));
export const supabase = createClient(
  url || 'https://placeholder.supabase.co',
  anonKey || 'placeholder-anon-key',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }
);

export type PartnerRole = 'admin' | 'partner';
export type Partner = {
  id: string; name: string; email: string; phone: string | null; role: PartnerRole;
  share_code: string; total_paid: number; pending_payout: number;
  username?: string | null; active?: boolean; must_change_password?: boolean;
  commission_type?: 'percent' | 'fixed'; commission_value?: number;
  partner_type?: PartnerType; payout_method?: PayoutMethod | null; payout_details?: string | null; payout_gift_store?: GiftStore | null;
  notify_email?: boolean; notify_sms?: boolean;
};
export type PartnerType = 'realtor' | 'contractor' | 'property_manager' | 'customer' | 'other';
export type PayoutMethod = 'etransfer' | 'giftcard';
export type GiftStore = 'amazon' | 'home_depot' | 'canadian_tire' | 'tim_hortons' | 'visa';
export const giftStoreLabel: Record<GiftStore, string> = { amazon: 'Amazon', home_depot: 'Home Depot', canadian_tire: 'Canadian Tire', tim_hortons: 'Tim Hortons', visa: 'Visa prepaid' };
export const payoutSummary = (p: Pick<Partner, 'payout_method' | 'payout_details' | 'payout_gift_store'>) =>
  p.payout_method === 'etransfer' ? `e-Transfer to ${p.payout_details ?? ''}` : p.payout_method === 'giftcard' ? `${giftStoreLabel[p.payout_gift_store ?? 'amazon']} gift card to ${p.payout_details ?? ''}` : 'Not set up';
export const partnerTypeLabel: Record<PartnerType, string> = {
  realtor: 'Realtor', contractor: 'Contractor / trades', property_manager: 'Property manager', customer: 'Past customer', other: 'Other'
};
export type BonusRule = { id: string; kind: 'inspection' | 'milestone'; label: string; amount: number; threshold: number | null };
export type ReferralStatus = 'new' | 'contacted' | 'inspection_scheduled' | 'quoted' | 'purchased' | 'completed' | 'cancelled' | 'closed';
export type Referral = {
  id: string; partner_id: string; prospect_name: string; prospect_phone: string;
  property_address: string; notes: string | null; status: ReferralStatus;
  final_job_value: number | null; commission_amount: number | null; invoice_number?: string | null;
  commission_type?: 'percent' | 'fixed' | null; commission_value?: number | null;
  prospect_email?: string | null; partner_note?: string | null; cancel_reason?: string | null; duplicate_of?: string | null; duplicate_resolution?: 'kept_original' | 'credited_new' | 'promoted' | null;
  created_at: string; inspection_at?: string | null; install_at?: string | null;
};
/* the same names the CRM uses for each step */
export const statusLabel: Record<ReferralStatus, string> = {
  new: 'New', contacted: 'New', inspection_scheduled: 'Inspection booked',
  quoted: 'Quoted', purchased: 'Sold', completed: 'Completed', cancelled: 'Lost', closed: 'Completed'
};
