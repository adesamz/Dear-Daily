import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { totp } from "./totp";

export const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };

export const admin = () => createClient(URL_, SERVICE, opts);
export const anon = () => createClient(URL_, ANON, opts);

/** Seeded fixtures (supabase/seed.sql). */
export const FIX = {
  pickup: "50000000-0000-4000-8000-000000000001",
  zone: "60000000-0000-4000-8000-000000000001",
  homePage: "70000000-0000-4000-8000-000000000001",
};

export async function dbAvailable() {
  try {
    const { error } = await admin().from("roles").select("id", { head: true, count: "exact" });
    return !error;
  } catch {
    return false;
  }
}

export { totp };

/**
 * A signed-in client for a throwaway test user holding `roles`. Staff roles that require MFA get a real
 * TOTP factor enrolled and an aal2 session, exactly as in production. Random password per run.
 */
export async function userClient(roles: string[] = [], opts2: { mfa?: boolean } = {}): Promise<{ sb: SupabaseClient; id: string; email: string }> {
  const a = admin();
  const email = `t-${randomUUID().slice(0, 8)}@example.test`;
  const password = `T-${randomUUID()}-a1!`;
  const { data, error } = await a.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: "Test User" } });
  if (error) throw error;
  const id = data.user.id;
  for (const r of roles) {
    const g = await a.from("user_roles").insert({ user_id: id, role_id: r });
    if (g.error) throw g.error;
  }
  const sb = createClient(URL_, ANON, opts);
  const s = await sb.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  if (opts2.mfa ?? roles.some((r) => r !== "delivery_personnel")) {
    const en = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "test" });
    if (en.error) throw en.error;
    const v = await sb.auth.mfa.challengeAndVerify({ factorId: en.data.id, code: totp(en.data.totp.secret) });
    if (v.error) throw v.error;
  }
  return { sb, id, email };
}

export const sellable = async (variantId: string) => {
  const { data, error } = await admin().rpc("variant_availability", { p_variant_ids: [variantId] });
  if (error) throw error;
  return (data as { available: number }[])[0].available;
};

const created: string[] = [];

/**
 * A throwaway, published test product with one tracked variant and one batch, so tests never disturb the
 * seeded catalogue. Archived again by `archiveTestProducts()`.
 */
export async function testProduct(o: { priceMinor?: number; qty?: number; expiresInDays?: number; araf?: boolean } = {}) {
  const a = admin();
  const { data: cat } = await a.from("categories").select("id").eq("is_active", true).limit(1).single();
  const slug = `test-${randomUUID().slice(0, 8)}`;
  const { data: p, error } = await a.from("products").insert({ slug, name: `Test product ${slug}`, category_id: cat!.id, status: "active", araf_eligible: o.araf ?? false }).select("id").single();
  if (error) throw error;
  created.push(p.id);
  const { data: v, error: vErr } = await a.from("product_variants").insert({ product_id: p.id, name: "500ml", sku: slug.toUpperCase(), price_minor: o.priceMinor ?? 280000 }).select("id, price_minor").single();
  if (vErr) throw vErr;
  if ((o.qty ?? 10) > 0) await addBatch(v.id, o.qty ?? 10, o.expiresInDays ?? 10);
  return { productId: p.id, slug, variantId: v.id as string, priceMinor: v.price_minor as number };
}

export async function addBatch(variantId: string, qty: number, expiresInDays: number) {
  const today = new Date().toISOString().slice(0, 10);
  const exp = new Date(Date.now() + expiresInDays * 86_400_000).toISOString().slice(0, 10);
  const made = expiresInDays < 0 ? exp : today;
  const { error } = await admin().from("inventory_batches").insert({
    variant_id: variantId, location_id: FIX.pickup, batch_number: `T-${randomUUID().slice(0, 8)}`,
    received_on: made, manufactured_on: made, expires_on: exp, qty_received: qty, qty_available: qty,
  });
  if (error) throw error;
}

export async function archiveTestProducts() {
  if (created.length) await admin().from("products").update({ status: "archived" }).in("id", created.splice(0));
}

export function orderPayload(items: { variant_id: string; quantity: number }[], extra: Record<string, unknown> = {}) {
  return {
    idempotency_key: `test-${randomUUID()}`,
    environment: "test",
    customer: { full_name: "Ada Test", email: `buyer-${randomUUID().slice(0, 6)}@example.test`, phone: "08031234567" },
    fulfilment: { method: "pickup", pickup_location_id: FIX.pickup },
    payment_method: "paystack",
    items: items.map((i) => ({ ...i, options: {} })),
    ...extra,
  };
}

export async function placeOrder(items: { variant_id: string; quantity: number }[], extra: Record<string, unknown> = {}) {
  const { data, error } = await admin().rpc("place_order", { p: orderPayload(items, extra) });
  if (error) throw error;
  return data as { order_id: string; order_number: string; tracking_token: string; total_minor: number; existing: boolean };
}

export async function createPayment(orderId: string, provider = "paystack") {
  const reference = `TST-${randomUUID().slice(0, 12)}`;
  const { data, error } = await admin().rpc("create_payment", { p_order_id: orderId, p_provider: provider, p_reference: reference, p_environment: "test" });
  if (error) throw error;
  return data as { id: string; reference: string; amount_minor: number };
}
