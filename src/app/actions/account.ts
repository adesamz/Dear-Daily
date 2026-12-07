"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/auth";
import { addToCart } from "@/lib/cart";
import { normaliseNigerianPhone } from "@/lib/phone";
import { enforceRateLimit } from "@/lib/rate-limit";
import { lagosToday } from "@/lib/utils";

export type ActionState = { ok: boolean; message: string } | null;
const uuid = z.string().uuid();

async function myCustomer() {
  const viewer = await requireUser();
  const sb = await createClient();
  const { data } = await sb.from("customers").select("id, email").eq("user_id", viewer.id).maybeSingle();
  return { viewer, sb, customer: data };
}

export async function updateProfileAction(_: ActionState, form: FormData): Promise<ActionState> {
  const { viewer, sb, customer } = await myCustomer();
  const parsed = z.object({ full_name: z.string().trim().min(2).max(120), phone: z.string().trim().max(30) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "Please enter your name." };
  const phone = parsed.data.phone ? normaliseNigerianPhone(parsed.data.phone) : null;
  if (parsed.data.phone && !phone) return { ok: false, message: "Enter a valid Nigerian mobile number." };
  const a = await sb.from("profiles").update({ full_name: parsed.data.full_name, phone }).eq("id", viewer.id);
  const b = customer ? await sb.from("customers").update({ full_name: parsed.data.full_name, phone }).eq("id", customer.id) : { error: null };
  if (a.error || b.error) return { ok: false, message: "Couldn't save your details." };
  revalidatePath("/account");
  return { ok: true, message: "Saved." };
}

const addressSchema = z.object({
  id: uuid.optional().or(z.literal("")),
  label: z.string().trim().min(1).max(40),
  recipient_name: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  street: z.string().trim().min(3).max(200),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(60),
  landmark: z.string().trim().max(160).optional(),
  zone_id: uuid.optional().or(z.literal("")),
  is_default: z.string().optional(),
});

export async function saveAddressAction(_: ActionState, form: FormData): Promise<ActionState> {
  const { sb, customer } = await myCustomer();
  if (!customer) return { ok: false, message: "Account not ready yet." };
  const parsed = addressSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "Please complete the address." };
  const { id, is_default, zone_id, phone, ...rest } = parsed.data;
  const ph = phone ? normaliseNigerianPhone(phone) : null;
  if (phone && !ph) return { ok: false, message: "Enter a valid Nigerian mobile number." };
  const row = { ...rest, phone: ph, zone_id: zone_id || null, is_default: is_default === "on", customer_id: customer.id };
  if (row.is_default) await sb.from("customer_addresses").update({ is_default: false }).eq("customer_id", customer.id);
  const res = id ? await sb.from("customer_addresses").update(row).eq("id", id) : await sb.from("customer_addresses").insert(row);
  if (res.error) return { ok: false, message: "Couldn't save the address." };
  revalidatePath("/account/addresses");
  return { ok: true, message: "Address saved." };
}

export async function deleteAddressAction(id: string) {
  const { sb } = await myCustomer();
  if (!uuid.safeParse(id).success) return;
  await sb.from("customer_addresses").delete().eq("id", id); // RLS limits to own addresses
  revalidatePath("/account/addresses");
}

export async function cancelMyOrderAction(orderId: string): Promise<ActionState> {
  await requireUser();
  const sb = await createClient();
  const { error } = await sb.rpc("cancel_my_order", { p_order_id: orderId });
  if (error) return { ok: false, message: error.message.includes("NOT_CANCELLABLE") ? "This order can no longer be cancelled online. Please contact us." : "Couldn't cancel the order." };
  revalidatePath("/account/orders");
  return { ok: true, message: "Order cancelled." };
}

export async function reorderAction(orderId: string): Promise<ActionState> {
  await requireUser();
  const sb = await createClient();
  const { data: items } = await sb.from("order_items").select("variant_id, quantity, options").eq("order_id", orderId);
  if (!items?.length) return { ok: false, message: "Order not found." };
  let added = 0;
  for (const i of items) {
    if (!i.variant_id) continue;
    try {
      await addToCart({ variantId: i.variant_id, quantity: i.quantity, options: (i.options as { selections?: { variant_id: string; quantity: number }[] }) ?? undefined });
      added++;
    } catch {
      /* unavailable items are skipped; the cart re-prices and flags anything out of stock */
    }
  }
  return added ? { ok: true, message: `Added ${added} item${added > 1 ? "s" : ""} to your cart at today's prices.` } : { ok: false, message: "Those items are no longer available." };
}

export async function subscriptionActionAction(id: string, action: "pause" | "resume" | "skip" | "cancel"): Promise<ActionState> {
  await requireUser();
  const sb = await createClient();
  const { error } = await sb.rpc("subscription_action", { p_subscription_id: id, p_action: action, p_until: null });
  if (error) return { ok: false, message: "That change isn't possible right now." };
  revalidatePath("/account/subscriptions");
  return { ok: true, message: "Subscription updated." };
}

const subSchema = z.object({
  frequency: z.enum(["weekly", "biweekly", "monthly"]),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  address_id: uuid,
  items: z.array(z.object({ variant_id: uuid, quantity: z.number().int().min(1).max(50) })).min(1).max(20),
});

/** Subscriptions run in "reminder" mode: before each delivery the customer is reminded and pays — no automatic charges. */
export async function createSubscriptionAction(input: z.infer<typeof subSchema>): Promise<ActionState> {
  const { viewer, customer } = await myCustomer();
  await enforceRateLimit("subscription-create", 5, 60 * 60_000).catch(() => null);
  const parsed = subSchema.safeParse(input);
  if (!parsed.success || !customer) return { ok: false, message: "Please complete all fields." };
  if (parsed.data.start_date <= lagosToday()) return { ok: false, message: "Choose a start date from tomorrow onwards." };
  const db = createAdminClient();
  const { data: settings } = await db.from("site_settings").select("value").eq("key", "commerce").single();
  if (!(settings?.value as { subscriptions_enabled?: boolean })?.subscriptions_enabled) return { ok: false, message: "Subscriptions aren't available yet." };
  const { data: address } = await db.from("customer_addresses").select("*").eq("id", parsed.data.address_id).eq("customer_id", customer.id).maybeSingle();
  if (!address) return { ok: false, message: "Choose one of your saved addresses." };
  const ids = parsed.data.items.map((i) => i.variant_id);
  const { data: variants } = await db.from("product_variants").select("id, is_active, products!product_variants_product_id_fkey(status, subscription_eligible)").in("id", ids);
  const ok = (variants ?? []).filter((v) => {
    const p = v.products as unknown as { status: string; subscription_eligible: boolean };
    return v.is_active && p.status === "active" && p.subscription_eligible;
  });
  if (ok.length !== new Set(ids).size) return { ok: false, message: "Some items can't be subscribed to." };
  const { data: sub, error } = await db
    .from("subscriptions")
    .insert({
      customer_id: customer.id,
      user_id: viewer.id,
      frequency: parsed.data.frequency,
      next_delivery_date: parsed.data.start_date,
      billing_mode: "reminder",
      delivery_zone_id: address.zone_id,
      delivery_address: { street: address.street, city: address.city, state: address.state, landmark: address.landmark },
    })
    .select("id")
    .single();
  if (error || !sub) return { ok: false, message: "Couldn't create the subscription." };
  await db.from("subscription_items").insert(parsed.data.items.map((i) => ({ ...i, subscription_id: sub.id })));
  await db.from("subscription_events").insert({ subscription_id: sub.id, event: "created", actor_id: viewer.id, detail: { billing_mode: "reminder" } });
  revalidatePath("/account/subscriptions");
  return { ok: true, message: "Subscription created. We'll remind you before each delivery." };
}

export async function submitReviewAction(_: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  const parsed = z
    .object({ product_id: uuid, rating: z.coerce.number().int().min(1).max(5), title: z.string().trim().max(140).optional(), body: z.string().trim().max(4000).optional() })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: "Please choose a rating." };
  const sb = await createClient();
  const { error } = await sb.rpc("submit_review", { p_product_id: parsed.data.product_id, p_rating: parsed.data.rating, p_title: parsed.data.title ?? "", p_body: parsed.data.body ?? "" });
  if (error) return { ok: false, message: error.message.includes("NOT_ELIGIBLE") ? "You can review products from delivered orders." : error.code === "23505" ? "You've already reviewed this product." : "Couldn't submit your review." };
  return { ok: true, message: "Thank you! Your review will appear once it has been checked." };
}

export async function setMarketingAction(subscribed: boolean): Promise<ActionState> {
  const { viewer } = await myCustomer();
  if (!viewer.email) return { ok: false, message: "No email on file." };
  const now = new Date().toISOString();
  await createAdminClient()
    .from("marketing_consents")
    .upsert(
      subscribed
        ? { email: viewer.email, channel: "email", status: "subscribed", source: "account", consented_at: now, withdrawn_at: null, user_id: viewer.id, updated_at: now }
        : { email: viewer.email, channel: "email", status: "unsubscribed", source: "account", withdrawn_at: now, user_id: viewer.id, updated_at: now },
      { onConflict: "email,channel" },
    );
  revalidatePath("/account/profile");
  return { ok: true, message: subscribed ? "You're subscribed to marketing emails." : "You've been unsubscribed from marketing emails." };
}

export async function requestDataAction(kind: "export" | "deletion"): Promise<ActionState> {
  const { viewer, customer } = await myCustomer();
  await createAdminClient().from("support_requests").insert({
    user_id: viewer.id,
    name: "Account holder",
    email: viewer.email ?? customer?.email ?? "unknown@invalid",
    topic: "data_request",
    message: kind === "export" ? "Customer requested a copy of their personal data (NDPA data subject request)." : "Customer requested deletion of their account and personal data (NDPA data subject request).",
  });
  return { ok: true, message: "Request received. We'll confirm by email — usually within 7 days." };
}
