"use server";

import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getViewer } from "@/lib/auth";

export type FormState = { ok: boolean; message: string } | null;

const newsletterSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  consent: z.literal("on"),
});

/** Marketing consent is explicit (unticked checkbox) and recorded with source + timestamp. */
export async function subscribeNewsletter(_: FormState, formData: FormData): Promise<FormState> {
  try {
    await enforceRateLimit("newsletter", 5, 60_000);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const parsed = newsletterSchema.safeParse({ email: formData.get("email"), consent: formData.get("consent") });
  if (!parsed.success) return { ok: false, message: "Please enter a valid email and tick the consent box." };
  const viewer = await getViewer();
  const { error } = await createAdminClient()
    .from("marketing_consents")
    .upsert(
      { email: parsed.data.email, channel: "email", status: "subscribed", source: "newsletter_form", consented_at: new Date().toISOString(), withdrawn_at: null, user_id: viewer?.id ?? null, updated_at: new Date().toISOString() },
      { onConflict: "email,channel" },
    );
  if (error) return { ok: false, message: "We couldn't subscribe you right now. Please try again." };
  return { ok: true, message: "You're on the list. Thank you!" };
}

export async function unsubscribe(token: string) {
  if (!/^[a-f0-9]{32}$/.test(token)) return false;
  const { data } = await createAdminClient()
    .from("marketing_consents")
    .update({ status: "unsubscribed", withdrawn_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("unsubscribe_token", token)
    .select("id");
  return Boolean(data?.length);
}

const supportSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  order_number: z.string().trim().max(30).optional().or(z.literal("")),
  topic: z.enum(["general", "order", "delivery", "payment", "refund", "product", "account", "corporate", "data_request"]),
  message: z.string().trim().min(5).max(4000),
});

export async function submitSupportRequest(_: FormState, formData: FormData): Promise<FormState> {
  try {
    await enforceRateLimit("support", 5, 10 * 60_000);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const parsed = supportSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: "Please complete the required fields." };
  const viewer = await getViewer();
  const { error } = await createAdminClient()
    .from("support_requests")
    .insert({ ...parsed.data, phone: parsed.data.phone || null, order_number: parsed.data.order_number || null, user_id: viewer?.id ?? null });
  if (error) return { ok: false, message: "We couldn't send your message. Please try again or reach us on WhatsApp." };
  return { ok: true, message: "Thanks — we've received your message and will reply by email." };
}

const corporateSchema = z.object({
  company_name: z.string().trim().min(2).max(160),
  contact_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  phone: z.string().trim().min(7).max(30),
  business_type: z.enum(["office", "hotel", "restaurant", "school", "supermarket", "events", "distributor", "other"]),
  expected_monthly_volume: z.string().trim().max(200).optional(),
  notes: z.string().trim().max(2000).optional(),
});

export async function submitCorporateApplication(_: FormState, formData: FormData): Promise<FormState> {
  try {
    await enforceRateLimit("corporate", 3, 10 * 60_000);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const parsed = corporateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: "Please complete the required fields." };
  const viewer = await getViewer();
  const { error } = await createAdminClient().from("corporate_accounts").insert({ ...parsed.data, user_id: viewer?.id ?? null });
  if (error) return { ok: false, message: "We couldn't submit your application. Please try again." };
  return { ok: true, message: "Thank you. Our team will review your application and get in touch." };
}

export async function unsubscribeAction(_: FormState, formData: FormData): Promise<FormState> {
  try {
    await enforceRateLimit("unsubscribe", 10, 60_000);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const ok = await unsubscribe(String(formData.get("token") ?? ""));
  return ok
    ? { ok: true, message: "You've been unsubscribed. Order updates will still be sent." }
    : { ok: false, message: "This link is invalid or has already been used." };
}
