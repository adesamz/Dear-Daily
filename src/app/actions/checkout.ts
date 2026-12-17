"use server";

import { z } from "zod";
import { randomBytes } from "node:crypto";
import { getCart, clearCart, resolveCart, type Quote } from "@/lib/cart";
import { getViewer } from "@/lib/auth";
import { arafAccessDecision, arafCustomerReference, arafOwnershipRequired, newLinkToken } from "@/lib/payments/araf/customer-link";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { enforceRateLimit, RateLimitError } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";
import { normaliseNigerianPhone } from "@/lib/phone";
import { startPayment, type ArafOwner } from "@/lib/payments/service";
import { loadCustomerOrder } from "@/lib/order-access";
import type { ProviderId } from "@/lib/payments/types";

const uuid = z.string().uuid();

const fulfilmentSchema = z.discriminatedUnion("method", [
  z.object({
    method: z.literal("delivery"),
    zone_id: uuid,
    slot_id: uuid.optional().nullable(),
    delivery_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    address: z.object({
      street: z.string().trim().min(3).max(200),
      city: z.string().trim().min(2).max(80),
      state: z.string().trim().min(2).max(60),
      landmark: z.string().trim().max(160).optional().or(z.literal("")),
    }),
    instructions: z.string().trim().max(500).optional().or(z.literal("")),
  }),
  z.object({
    method: z.literal("pickup"),
    pickup_location_id: uuid,
    instructions: z.string().trim().max(500).optional().or(z.literal("")),
  }),
]);

const checkoutSchema = z.object({
  idempotencyKey: z.string().min(16).max(80),
  customer: z.object({
    full_name: z.string().trim().min(2, "Please enter your full name").max(120),
    email: z.string().trim().toLowerCase().email("Please enter a valid email"),
    phone: z.string().trim().refine((v) => normaliseNigerianPhone(v) !== null, "Enter a valid Nigerian mobile number"),
  }),
  fulfilment: fulfilmentSchema,
  payment_method: z.enum(["paystack", "flutterwave", "bank_transfer", "araf"]),
  save_address: z.boolean().optional(),
  marketing_consent: z.boolean().optional(),
  accept_terms: z.literal(true, { message: "Please accept the terms to continue" }),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;

/** Live quote (prices, coupon, delivery fee) for the current server-side cart and chosen fulfilment. Never trusts client totals. */
export async function quoteCheckoutAction(fulfilment: unknown, email?: string): Promise<Quote | null> {
  const ful = z.record(z.string(), z.unknown()).safeParse(fulfilment);
  const cart = await getCart(ful.success ? ful.data : {}, email && z.string().email().safeParse(email).success ? email : null);
  return cart.quote;
}

const ERROR_TEXT: Record<string, string> = {
  INVALID_NAME: "Please enter your full name.",
  INVALID_EMAIL: "Please enter a valid email address.",
  INVALID_PHONE: "Please enter a valid Nigerian mobile number.",
  PAYMENT_METHOD_UNAVAILABLE: "That payment method isn't available. Please choose another.",
  PAYMENT_METHOD_MIN_ORDER: "Your order is below the minimum for this payment method.",
  PAYMENT_METHOD_MAX_ORDER: "Your order is above the maximum for this payment method.",
  CART_INVALID: "Some items in your cart changed. Please review your cart.",
  COUPON_INVALID: "Your promo code can't be applied to this order.",
  DELIVERY_ZONE_REQUIRED: "Please choose a delivery area.",
  ADDRESS_REQUIRED: "Please enter your delivery address.",
  DELIVERY_DATE_REQUIRED: "Please choose a delivery date.",
  DELIVERY_DATE_UNAVAILABLE: "That delivery date isn't available. Please choose a later date.",
  DELIVERY_DATE_TOO_FAR: "Please choose a date within the next 30 days.",
  DELIVERY_DATE_FULL: "That day is fully booked. Please choose another date.",
  DELIVERY_SLOT_REQUIRED: "Please choose a delivery time slot.",
  DELIVERY_SLOT_UNAVAILABLE: "That time slot isn't available on the chosen day.",
  DELIVERY_SLOT_CUTOFF_PASSED: "The cut-off for that slot has passed. Please choose another.",
  DELIVERY_SLOT_FULL: "That time slot is full. Please choose another.",
  ARAF_NOT_AVAILABLE: "Pay with ARAF isn't available right now.",
  ARAF_BELOW_MINIMUM: "Your order is below the minimum for Pay with ARAF.",
  ARAF_ABOVE_MAXIMUM: "Your order is above the maximum for Pay with ARAF.",
  ARAF_ITEM_NOT_ELIGIBLE: "Some items in your cart aren't eligible for Pay with ARAF.",
  INSUFFICIENT_STOCK: "Sorry — some items just sold out. Please review your cart.",
  BELOW_MIN_ORDER: "Your order is below the minimum for this delivery area.",
};

function messageFor(raw: string) {
  const code = Object.keys(ERROR_TEXT).find((k) => raw.includes(k));
  return code ? ERROR_TEXT[code] : "We couldn't place your order. Please try again.";
}

export type PlaceOrderResult =
  | { ok: true; redirect: string; orderNumber: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** The Pay with ARAF owner for a signed-in user. Derived server-side only; misconfiguration fails closed. */
function arafOwnerFor(userId: string): ArafOwner {
  const e = env();
  return {
    customerReference: arafCustomerReference(userId, e.PAYMENT_ENVIRONMENT, e.ARAF_CUSTOMER_REF_SECRET ?? ""),
    linkToken: newLinkToken().token,
  };
}

/**
 * Ownership fields are only needed when ARAF customer linking is enabled. The local simulator does not use
 * customer linking, so it must not require or generate the HMAC secret when linking is disabled.
 */
function arafOwnerForCheckout(userId: string): ArafOwner | undefined {
  const e = env();
  if (!arafOwnershipRequired(e.ARAF_MODE, e.ARAF_CUSTOMER_LINKING_CONTRACT === "true")) return undefined;
  return arafOwnerFor(userId);
}

export async function placeOrderAction(input: CheckoutInput): Promise<PlaceOrderResult> {
  try {
    await enforceRateLimit("checkout", 10, 10 * 60_000);
  } catch (e) {
    if (e instanceof RateLimitError) return { ok: false, error: e.message };
    throw e;
  }
  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[i.path.join(".")] = i.message;
    return { ok: false, error: "Please check the highlighted fields.", fieldErrors };
  }
  const data = parsed.data;
  const viewer = await getViewer();
  // Refuse Pay with ARAF before any order exists when the customer is a guest or ownership linking is not enabled.
  const access = arafAccessDecision({
    signedIn: Boolean(viewer),
    provider: data.payment_method,
    linkingEnabled: env().ARAF_CUSTOMER_LINKING_CONTRACT === "true",
    sandbox: env().ARAF_MODE === "sandbox",
  });
  if (!access.allowed) return { ok: false, error: access.message };
  const cartId = await resolveCart(false);
  const cart = await getCart();
  if (!cartId || !cart.items.length) return { ok: false, error: "Your cart is empty." };

  const phone = normaliseNigerianPhone(data.customer.phone)!;
  const fulfilment =
    data.fulfilment.method === "delivery"
      ? { ...data.fulfilment, slot_id: data.fulfilment.slot_id || null, delivery_date: data.fulfilment.delivery_date || null }
      : data.fulfilment;

  const db = createAdminClient();
  const { data: placed, error } = await db.rpc("place_order", {
    p: {
      idempotency_key: data.idempotencyKey,
      user_id: viewer?.id ?? null,
      environment: env().PAYMENT_ENVIRONMENT,
      customer: { ...data.customer, phone },
      fulfilment,
      payment_method: data.payment_method,
      coupon_code: cart.coupon_code,
      // Items come from the server-side cart; prices are recomputed in the database.
      items: cart.items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity, options: i.options ?? {} })),
    },
  });
  if (error) {
    logger.warn("checkout.place_order_failed", { code: error.message.split(":")[0] });
    return { ok: false, error: messageFor(error.message) };
  }
  const order = placed as { order_id: string; order_number: string; tracking_token: string; existing: boolean };

  if (!order.existing) {
    await clearCart(cartId);
    if (viewer && data.save_address && fulfilment.method === "delivery") {
      const { data: customer } = await db.from("customers").select("id").eq("user_id", viewer.id).maybeSingle();
      if (customer) {
        await db.from("customer_addresses").insert({
          customer_id: customer.id,
          label: "Delivery",
          recipient_name: data.customer.full_name,
          phone,
          street: fulfilment.address.street,
          city: fulfilment.address.city,
          state: fulfilment.address.state,
          landmark: fulfilment.address.landmark || null,
          zone_id: fulfilment.zone_id,
        });
      }
    }
    if (data.marketing_consent) {
      await db.from("marketing_consents").upsert(
        { email: data.customer.email, channel: "email", status: "subscribed", source: "checkout", consented_at: new Date().toISOString(), withdrawn_at: null, user_id: viewer?.id ?? null, updated_at: new Date().toISOString() },
        { onConflict: "email,channel" },
      );
    }
  }

  const paymentPage = `/checkout/payment?order=${encodeURIComponent(order.order_number)}&t=${order.tracking_token}`;
  const result = await startPayment(
    order.order_id,
    data.payment_method as ProviderId,
    viewer && data.payment_method === "araf" ? arafOwnerForCheckout(viewer.id) : undefined,
  );
  if (result.kind === "redirect") return { ok: true, redirect: result.url, orderNumber: order.order_number };
  // Instructions (bank transfer) or a provider error: the payment page shows details and retry options.
  return { ok: true, redirect: result.kind === "error" ? `${paymentPage}&error=${encodeURIComponent(result.message)}` : paymentPage, orderNumber: order.order_number };
}

/** Retry / switch payment method for an unpaid order (requires the tracking token). */
export async function retryPaymentAction(orderNumber: string, token: string, provider: ProviderId): Promise<{ ok: boolean; redirect?: string; error?: string }> {
  try {
    await enforceRateLimit("retry-payment", 10, 10 * 60_000);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (!["paystack", "flutterwave", "bank_transfer", "araf"].includes(provider)) return { ok: false, error: "Unknown payment method." };
  const order = await loadCustomerOrder(orderNumber, token);
  if (!order) return { ok: false, error: "Order not found." };
  if (order.payment_status === "paid") return { ok: true, redirect: `/checkout/confirmation?order=${order.order_number}&t=${order.tracking_token}` };
  const { data: enabled } = await createAdminClient().from("payment_providers").select("id").eq("id", provider).eq("is_enabled", true).maybeSingle();
  if (!enabled) return { ok: false, error: "That payment method isn't available." };
  // Ownership: the tracking token alone never unlocks Pay with ARAF. The signed-in owner of the order must be the viewer.
  const viewer = await getViewer();
  const owns = Boolean(viewer) && viewer?.id === order.user_id;
  const access = arafAccessDecision({
    signedIn: owns,
    provider,
    linkingEnabled: env().ARAF_CUSTOMER_LINKING_CONTRACT === "true",
    sandbox: env().ARAF_MODE === "sandbox",
  });
  if (!access.allowed) return { ok: false, error: access.message };
  if (provider === "araf") {
    // Re-validate eligibility (amount limits + every item) server-side before starting an ARAF journey.
    const { data: eligible } = await createAdminClient().rpc("araf_order_eligible", { p_order_id: order.id });
    if (!eligible) return { ok: false, error: "This order isn't eligible for Pay with ARAF." };
  }
  const result = await startPayment(order.id, provider, provider === "araf" && viewer ? arafOwnerForCheckout(viewer.id) : undefined);
  if (result.kind === "error") return { ok: false, error: result.message };
  const page = `/checkout/payment?order=${order.order_number}&t=${order.tracking_token}`;
  return { ok: true, redirect: result.kind === "redirect" ? result.url : page };
}

const RECEIPT_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

/** Upload a bank-transfer receipt for staff review. This NEVER marks the order as paid. */
export async function uploadReceiptAction(_: unknown, formData: FormData): Promise<{ ok: boolean; message: string }> {
  try {
    await enforceRateLimit("receipt", 5, 10 * 60_000);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const orderNumber = String(formData.get("order") ?? "");
  const token = String(formData.get("t") ?? "");
  const file = formData.get("receipt");
  const order = await loadCustomerOrder(orderNumber, token);
  if (!order) return { ok: false, message: "Order not found." };
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Please choose a file." };
  if (file.size > 5 * 1024 * 1024) return { ok: false, message: "Receipts must be under 5 MB." };
  if (!RECEIPT_TYPES.has(file.type)) return { ok: false, message: "Upload a JPG, PNG, WEBP or PDF." };
  const db = createAdminClient();
  const { data: payment } = await db
    .from("payments")
    .select("id, reference")
    .eq("order_id", order.id)
    .eq("provider", "bank_transfer")
    .in("status", ["initiated", "pending"])
    .maybeSingle();
  if (!payment) return { ok: false, message: "There's no pending bank transfer for this order." };
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" }[file.type];
  const path = `${order.id}/${payment.reference}-${randomBytes(4).toString("hex")}.${ext}`;
  const { error } = await db.storage.from("payment-receipts").upload(path, file, { contentType: file.type, upsert: false });
  if (error) return { ok: false, message: "Upload failed. Please try again." };
  await db.rpc("mark_payment_pending", { p_reference: payment.reference, p_receipt_path: path });
  await db.rpc("queue_admin_alert", { p_template: "admin_bank_receipt", p_payload: { order_number: order.order_number, reference: payment.reference }, p_order_id: order.id });
  return { ok: true, message: "Receipt received. We'll confirm your payment once the transfer is verified in our bank account." };
}
