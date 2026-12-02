import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// Sends a partner one queued message from public.partner_notifications (queued by database triggers
// when a referral changes stage, a commission or bonus is recorded, or a payout is marked paid).
// Called by pg_net with {id}. Each row is claimed once, so a repeated call never sends twice.
// GET ?check=1 reports which channels are configured (no secrets).
const PORTAL = "https://partner.windowtuneup.ca";
const OFFICE = "hello@windowtuneup.ca";
const FROM = "Window Tune-Up Co. <hello@windowtuneup.ca>";
const COMPANY = "Window Tune-Up Co.";
const PHONE = "(780) 604-3332";

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const money = (n: unknown) => new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(Number(n || 0));
const shortName = (full: unknown) => {
  const parts = String(full ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "your referral";
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
};
const STORES: Record<string, string> = { amazon: "Amazon", home_depot: "Home Depot", canadian_tire: "Canadian Tire", tim_hortons: "Tim Hortons", visa: "Visa prepaid" };
const methodText = (m: string | null, store?: string | null) => m === "etransfer" ? " by Interac e-Transfer" : m === "giftcard" ? ` as a gift card (${STORES[store ?? "amazon"] ?? "gift card"})` : "";

type Msg = { subject: string; line: string; extra?: string };

function compose(kind: string, n: any, r: any, p: any, partner: any): Msg | null {
  const who = shortName(r?.prospect_name);
  const note = r?.partner_note ? `Note from Roman: ${r.partner_note}` : undefined;
  const lostWhy = [r?.cancel_reason ? `Why: ${r.cancel_reason}` : "", note ?? ""].filter(Boolean).join(" · ") || undefined;
  switch (kind) {
    case "status_contacted": return { subject: `We reached ${who}`, line: `Quick update: we've been in touch with ${who}, the customer you referred.` };
    case "status_inspection_scheduled": return { subject: `Inspection booked for ${who}`, line: `Good news: ${who} has booked an inspection with us.` };
    case "status_quoted": return { subject: `${who} has a quote`, line: `We've sent ${who} a quote. We'll let you know as soon as they decide.` };
    case "status_purchased": return { subject: `Job sold: ${who}`, line: `${who} went ahead with the job! Your commission is confirmed once the job is invoiced, and paid after it's complete.` };
    case "status_cancelled": return { subject: `Update on ${who}`, line: `${who} has decided not to go ahead for now. Thanks for the referral, it's still on record.`, extra: lostWhy };
    case "commission_pending": return { subject: `Job sold: ${money(p?.amount)} commission pending`, line: `${who} went ahead with the job. Your commission of ${money(p?.amount)} is confirmed and will be paid once the job is complete.` };
    case "bonus_earned": return { subject: `You earned a ${money(p?.amount)} bonus`, line: `You've earned a ${money(p?.amount)} bonus${p?.note ? ` (${p.note})` : ""}. It's added to your pending earnings.` };
    case "payout_paid": return { subject: `${money(p?.amount)} sent to you`, line: `We've sent you ${money(p?.amount)}${methodText(partner?.payout_method, partner?.payout_gift_store)}${p?.kind === "bonus" ? (p?.note ? ` for your ${p.note}` : " for your bonus") : r ? ` for the ${who} job` : ""}. Thank you for the referral!` };
    default: return null;
  }
}

const shell = (inner: string) => `<!doctype html><html><body style="margin:0;background:#f5f7fa;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#121417">
<div style="max-width:560px;margin:0 auto;padding:24px 16px"><div style="background:#262626;color:#fff;border-radius:12px 12px 0 0;padding:18px 22px;font-weight:800;font-size:18px">${COMPANY}</div>
<div style="background:#fff;border-radius:0 0 12px 12px;padding:22px;font-size:15px;line-height:1.5">${inner}</div>
<p style="font-size:12px;color:#5a6270;text-align:center;margin-top:14px">${COMPANY} · ${PHONE} · ${OFFICE}<br>You can turn these updates off in your partner dashboard under Settings.</p></div></body></html>`;

async function sendEmail(to: string, m: Msg, first: string) {
  const key = Deno.env.get("RESEND_API_KEY"); if (!key) throw new Error("email not configured");
  const html = shell(`<p>Hi ${esc(first)},</p><p>${esc(m.line)}</p>${m.extra ? `<p style="padding:10px 12px;background:#f1f4f8;border-radius:8px">${esc(m.extra)}</p>` : ""}<p><a href="${PORTAL}" style="display:inline-block;background:#007BFF;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:700">Open your dashboard</a></p><p>Roman<br>${COMPANY}</p>`);
  const text = `Hi ${first},\n\n${m.line}${m.extra ? `\n\n${m.extra}` : ""}\n\nYour dashboard: ${PORTAL}\n\nRoman\n${COMPANY}\n${PHONE}`;
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: OFFICE, subject: m.subject, html, text }) });
  if (!r.ok) throw new Error(`email ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

function e164(raw: unknown) {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  return d.length === 10 ? `+1${d}` : null;
}

async function sendSms(to: string, m: Msg) {
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID"), token = Deno.env.get("TWILIO_AUTH_TOKEN"), from = Deno.env.get("TWILIO_PHONE_NUMBER");
  if (!sid || !token || !from) throw new Error("sms not configured");
  const body = `${COMPANY}: ${m.line}${m.extra ? ` ${m.extra}` : ""} ${PORTAL.replace("https://", "")} Reply STOP to opt out.`;
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST", headers: { Authorization: `Basic ${btoa(`${sid}:${token}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: to, From: from, Body: body.slice(0, 600) }) });
  if (!r.ok) throw new Error(`sms ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "GET" && url.searchParams.get("check")) {
    return Response.json({ email: !!Deno.env.get("RESEND_API_KEY"), sms: !!(Deno.env.get("TWILIO_ACCOUNT_SID") && Deno.env.get("TWILIO_AUTH_TOKEN") && Deno.env.get("TWILIO_PHONE_NUMBER")) });
  }
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  let id = ""; try { id = String((await req.json())?.id ?? ""); } catch { /* ignore */ }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Missing id", { status: 400 });

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  // Claim the row: only one call can ever send it, and only within a day of it being queued.
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data: n } = await sb.from("partner_notifications").update({ sent_at: new Date().toISOString() })
    .eq("id", id).is("sent_at", null).gte("created_at", since).select("*").maybeSingle();
  if (!n) return new Response("Nothing to send", { status: 200 });
  const finish = (channels: string, error: string | null = null) => sb.from("partner_notifications").update({ channels, error }).eq("id", id);

  // A sale recorded together with its commission sends one message (the commission one), not two.
  if (n.kind === "status_purchased" && n.referral_id) {
    const { data: twin } = await sb.from("partner_notifications").select("id").eq("referral_id", n.referral_id).eq("kind", "commission_pending").limit(1);
    if (twin?.length) { await finish("skipped: commission message covers it"); return new Response("Skipped", { status: 200 }); }
  }

  const { data: partner } = await sb.from("partners").select("name,email,phone,role,active,notify_email,notify_sms,payout_method,payout_gift_store").eq("id", n.partner_id).maybeSingle();
  if (!partner || partner.role !== "partner" || partner.active === false) { await finish("skipped: inactive"); return new Response("Skipped", { status: 200 }); }
  const { data: r } = n.referral_id ? await sb.from("referrals").select("prospect_name,status,partner_note,cancel_reason").eq("id", n.referral_id).maybeSingle() : { data: null };
  const { data: p } = n.payout_id ? await sb.from("payouts").select("amount,kind,note,status").eq("id", n.payout_id).maybeSingle() : { data: null };
  const m = compose(n.kind, n, r, p, partner);
  if (!m) { await finish("skipped: unknown kind"); return new Response("Skipped", { status: 200 }); }

  const first = String(partner.name || "there").split(/\s+/)[0];
  const sent: string[] = [], errors: string[] = [];
  if (partner.notify_email !== false && partner.email) { try { await sendEmail(partner.email, m, first); sent.push("email"); } catch (e) { errors.push(String((e as Error).message)); } }
  const phone = e164(partner.phone);
  if (partner.notify_sms && phone) { try { await sendSms(phone, m); sent.push("sms"); } catch (e) { errors.push(String((e as Error).message)); } }
  await finish(sent.join(",") || "none", errors.length ? errors.join(" | ").slice(0, 500) : null);
  return new Response(sent.length ? `Sent: ${sent.join(",")}` : "Nothing sent", { status: 200 });
});
