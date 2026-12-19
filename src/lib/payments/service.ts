import "server-only";
import { randomBytes } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { env, siteUrl } from "@/lib/env";
import { redact } from "@/lib/redact";
import { logger } from "@/lib/logger";
import { paystack } from "./paystack";
import { flutterwave } from "./flutterwave";
import { bankTransfer } from "./bank-transfer";
import { arafClient, arafAvailable, ArafUnavailableError } from "./araf";
import { signPurchaseHandoff } from "./araf/handoff-token";
import { arafCheckoutUrl } from "./araf/checkout-url";
import { createHash } from "node:crypto";
import {
  PaymentProviderError,
  type InitializeResult,
  type OrderForPayment,
  type PaymentAdapter,
  type PaymentRecord,
  type ProviderId,
} from "./types";

const adapters: Record<Exclude<ProviderId, "araf">, PaymentAdapter> = { paystack, flutterwave, bank_transfer: bankTransfer };

export function adapterFor(provider: ProviderId): PaymentAdapter | null {
  return provider === "araf" ? null : adapters[provider];
}

export function providerReady(provider: ProviderId): boolean {
  if (provider === "araf") return arafAvailable();
  return adapters[provider]?.isConfigured() ?? false;
}

function newReference(orderNumber: string) {
  return `${orderNumber}-${randomBytes(5).toString("hex")}`.toUpperCase();
}

function paymentErrorDiagnostics(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { error_name: "UnknownError" };
  const cause = (error as Error & { cause?: unknown }).cause;
  if (!cause || typeof cause !== "object") return { error_name: error.name };
  const c = cause as {
    name?: unknown; message?: unknown; code?: unknown; syscall?: unknown;
    hostname?: unknown; port?: unknown;
  };
  const causeMessage = typeof c.message === "string"
    ? c.message.replace(/https?:\/\/[^\\s"'\x60]+/g, "[url]").slice(0, 240)
    : undefined;
  return {
    error_name: error.name,
    cause_name: typeof c.name === "string" ? c.name : undefined,
    cause_code: typeof c.code === "string" ? c.code : undefined,
    cause_syscall: typeof c.syscall === "string" ? c.syscall : undefined,
    cause_hostname: typeof c.hostname === "string" ? c.hostname : undefined,
    cause_port: typeof c.port === "number" ? c.port : undefined,
    cause_message: causeMessage,
  };
}

function arafEndpointHost(): string {
  try {
    return new URL(env().ARAF_BASE_URL || "https://pay-with-araf.onrender.com/api/v1").host;
  } catch {
    return "invalid-url";
  }
}

async function logAttempt(row: {
  payment_id: string | null; order_id: string; provider: string; operation: string; status: string; http_status?: number; response?: unknown;
}) {
  await createAdminClient().from("payment_attempts").insert({
    payment_id: row.payment_id,
    order_id: row.order_id,
    provider: row.provider,
    operation: row.operation,
    status: row.status,
    http_status: row.http_status ?? null,
    response_redacted: row.response === undefined ? null : redact(row.response),
    idempotency_key: `${row.operation}:${row.payment_id ?? row.order_id}:${randomBytes(6).toString("hex")}`,
  });
}

export type StartPaymentResult =
  | { kind: "redirect"; url: string; reference: string }
  | { kind: "instructions"; reference: string }
  | { kind: "error"; message: string };

/**
 * Start (or restart) a payment for an unpaid order. Each attempt gets a fresh reference; the order's
 * total is authoritative (amount comes from the database, never the browser).
 */
export async function startPayment(orderId: string, provider: ProviderId): Promise<StartPaymentResult> {
  const db = createAdminClient();
  const environment = env().PAYMENT_ENVIRONMENT;
  if (!providerReady(provider)) return { kind: "error", message: "This payment method is not available right now." };

  const { data: order } = await db
    .from("orders")
    .select("id, order_number, email, phone, full_name, total_minor, currency, tracking_token, payment_status, fulfilment_status, environment")
    .eq("id", orderId)
    .single();
  if (!order) return { kind: "error", message: "Order not found." };
  if (order.environment !== environment) return { kind: "error", message: "This order belongs to a different payment environment." };

  // Re-use a pending bank transfer rather than creating duplicates.
  if (provider === "bank_transfer") {
    const { data: existing } = await db
      .from("payments")
      .select("reference")
      .eq("order_id", orderId)
      .eq("provider", "bank_transfer")
      .in("status", ["initiated", "pending"])
      .maybeSingle();
    if (existing) return { kind: "instructions", reference: existing.reference };
  }

  // Pay with ARAF allows one open checkout per order: send the customer back to it rather than starting another.
  if (provider === "araf" && order.fulfilment_status === "pending_payment" && !PAID_STATUSES.has(order.payment_status)) {
    const open = await openArafCheckout(orderId);
    if (open) return { kind: "redirect", url: open.url, reference: open.reference };
  }

  const reference = newReference(order.order_number);
  const { data: payment, error } = await db.rpc("create_payment", {
    p_order_id: orderId,
    p_provider: provider,
    p_reference: reference,
    p_environment: environment,
  });
  if (error) {
    const msg = error.message.includes("ORDER_ALREADY_PAID")
      ? "This order has already been paid."
      : error.message.includes("ORDER_EXPIRED") || error.message.includes("ORDER_NOT_PAYABLE")
        ? "This order can no longer be paid. Please place a new order."
        : "We couldn't start your payment. Please try again.";
    return { kind: "error", message: msg };
  }
  const pay = payment as PaymentRecord;
  const returnUrl = `${siteUrl()}/checkout/confirmation?order=${encodeURIComponent(order.order_number)}&t=${encodeURIComponent(order.tracking_token)}&ref=${encodeURIComponent(reference)}`;

  try {
    let result: InitializeResult;
    if (provider === "araf") {
      result = await startArafSession(order as OrderForPayment, pay, returnUrl);
    } else {
      result = await adapters[provider].initialize({ order: order as OrderForPayment, payment: pay, returnUrl });
    }
    await logAttempt({ payment_id: pay.id, order_id: orderId, provider, operation: "initialize", status: "ok" });
    return result.kind === "redirect" ? { kind: "redirect", url: result.url, reference } : { kind: "instructions", reference };
  } catch (e) {
    logger.error("payment.initialize_failed", {
      provider,
      order: order.order_number,
      error: (e as Error).message,
      ...(provider === "araf" ? { araf_base_host: arafEndpointHost(), ...paymentErrorDiagnostics(e) } : {}),
    });
    await logAttempt({
      payment_id: pay.id,
      order_id: orderId,
      provider,
      operation: "initialize",
      status: "error",
      http_status: e instanceof PaymentProviderError ? e.httpStatus : undefined,
      response: { message: (e as Error).message },
    });
    await db.rpc("fail_payment", { p_reference: reference, p_reason: "Initialisation failed", p_status: "abandoned" });
    if (provider === "araf" && (e as Error).message.includes("DUPLICATE_CHECKOUT")) {
      // Pay with ARAF already has an open checkout for this order: take the customer back to it.
      const open = await openArafCheckout(orderId);
      if (open) return { kind: "redirect", url: open.url, reference: open.reference };
    }
    return {
      kind: "error",
      message: e instanceof ArafUnavailableError ? "Pay with ARAF is not available right now." : "We couldn't reach the payment provider. Please try again.",
    };
  }
}

async function startArafSession(order: OrderForPayment, payment: PaymentRecord, returnUrl: string): Promise<InitializeResult> {
  const db = createAdminClient();
  const client = arafClient();
  const { data: session, error } = await db
    .from("araf_checkout_sessions")
    .insert({ order_id: order.id, payment_id: payment.id, environment: client.environment })
    .select("id")
    .single();
  if (error) throw error;
  const { data: items } = await db.from("order_items").select("product_name, variant_name, quantity, unit_price_minor, sku, category_id").eq("order_id", order.id);
  const categoryIds = [...new Set((items ?? []).map((i) => i.category_id).filter((id): id is string => !!id))];
  const { data: categories } = categoryIds.length
    ? await db.from("categories").select("id, slug").in("id", categoryIds)
    : { data: [] as { id: string; slug: string }[] };
  const categorySlug = new Map((categories ?? []).map((c) => [c.id, c.slug]));
  const vendorReference = env().ARAF_VENDOR_REFERENCE;
  const { data: orderOwner2 } = await db.from("orders").select("user_id").eq("id", order.id).maybeSingle();
  if (!orderOwner2?.user_id) {
    // Pay with ARAF signs the customer in with their Dear & Daily account, so a guest order cannot use it.
    throw new ArafUnavailableError("Pay with ARAF needs a signed-in Dear & Daily customer");
  }
  const ddCustomerRef = createHash("sha256").update("dd-customer:" + orderOwner2.user_id).digest("hex");
  const created = await client.createSession({
    sessionId: session.id,
    orderNumber: order.order_number,
    amountMinor: payment.amount_minor,
    currency: payment.currency,
    customer: { name: order.full_name, email: order.email, phone: order.phone },
    items: (items ?? []).map((i) => ({
      name: `${i.product_name} ${i.variant_name}`,
      quantity: i.quantity,
      unitPriceMinor: i.unit_price_minor,
      sku: i.sku ?? undefined,
      category: (i.category_id && categorySlug.get(i.category_id)) || undefined,
      vendorReference,
    })),
    returnUrl,
    cancelUrl: `${siteUrl()}/checkout/payment?order=${encodeURIComponent(order.order_number)}&t=${encodeURIComponent(order.tracking_token)}`,
    customerReference: ddCustomerRef,
  });
  await db
    .from("araf_checkout_sessions")
    .update({ external_session_id: created.externalSessionId, checkout_url: created.checkoutUrl, expires_at: created.expiresAt })
    .eq("id", session.id);

  // Signed purchase handoff token (server-generated amount/order ref). Optional when keys are not configured.
  try {
    const { data: orderOwner } = await db.from("orders").select("user_id").eq("id", order.id).maybeSingle();
    const customerRef = orderOwner?.user_id ? createHash("sha256").update("dd-customer:" + orderOwner.user_id).digest("hex") : "";
    if (!customerRef) throw new Error("missing_customer_ref");
    const signed = signPurchaseHandoff({
      iss: process.env.DD_ARAF_HANDOFF_ISSUER ?? "dear-daily",
      aud: process.env.DD_ARAF_HANDOFF_AUDIENCE ?? "pay-with-araf",
      merchant_id: process.env.ARAF_MERCHANT_ID ?? "dear-daily",
      customer_ref: customerRef,
      order_reference: order.order_number,
      amount_kobo: payment.amount_minor,
      currency: "NGN",
      transaction_id: "dd-order-" + order.order_number + "-" + payment.reference,
    });
    await db.from("araf_purchase_handoff_tokens").insert({
      order_id: order.id,
      transaction_id: signed.payload.transaction_id,
      order_reference: signed.payload.order_reference,
      amount_kobo: signed.payload.amount_kobo,
      currency: signed.payload.currency,
      token_hash: createHash("sha256").update(signed.token).digest("hex"),
      expires_at: new Date(signed.payload.exp * 1000).toISOString(),
    });
  } catch (e) {
    logger.warn("araf.handoff_token_skipped", { order: order.order_number, error: (e as Error).message });
  }
  await db.rpc("araf_apply_status", { p_session_id: session.id, p_to: "application_pending", p_source: "system", p_data: {} });
  return { kind: "redirect", url: arafCheckoutUrl(created.checkoutUrl) };
}

const PAID_STATUSES = new Set(["paid", "partially_refunded", "refunded"]);
/** Pay with ARAF statuses in which the customer can still continue the checkout. */
const OPEN_ARAF_STATUSES = ["application_pending", "application_in_progress", "submitted", "under_review", "offer_available"];

/**
 * The order's open Pay with ARAF checkout, if there is one: the newest session that Pay with ARAF created, that is
 * still in progress, not expired, and whose payment is still waiting. Anything unexpected: null, and the caller
 * carries on as before.
 */
async function openArafCheckout(orderId: string): Promise<{ url: string; reference: string } | null> {
  try {
    const db = createAdminClient();
    const { data: session } = await db
      .from("araf_checkout_sessions")
      .select("checkout_url, expires_at, payment_id")
      .eq("order_id", orderId)
      .eq("environment", arafClient().environment)
      .not("checkout_url", "is", null)
      .in("status", OPEN_ARAF_STATUSES)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!session?.checkout_url) return null;
    if (session.expires_at && new Date(session.expires_at).getTime() <= Date.now()) return null;
    const { data: payment } = await db.from("payments").select("reference, status").eq("id", session.payment_id).maybeSingle();
    if (!payment || !["initiated", "pending"].includes(payment.status)) return null;
    logger.info("araf.checkout_reopened", { reference: payment.reference });
    return { url: arafCheckoutUrl(session.checkout_url), reference: payment.reference };
  } catch (e) {
    logger.warn("araf.checkout_reopen_skipped", { error: (e as Error).message });
    return null;
  }
}

export type VerifyOutcome = "confirmed" | "already_confirmed" | "failed" | "pending" | "amount_mismatch" | "duplicate_payment" | "not_found" | "error";

/** Verify a payment against the provider's API and apply the result transactionally. Safe to call repeatedly. */
export async function verifyAndApply(reference: string, source: "return" | "webhook" | "reconcile"): Promise<VerifyOutcome> {
  const db = createAdminClient();
  const { data: payment } = await db.from("payments").select("*").eq("reference", reference).maybeSingle();
  if (!payment) return "not_found";
  const pay = payment as PaymentRecord;
  if (pay.status === "success") return "already_confirmed";
  if (pay.environment !== env().PAYMENT_ENVIRONMENT) {
    logger.warn("payment.environment_mismatch", { reference });
    return "error";
  }
  if (pay.provider === "araf") {
    // ARAF orders are confirmed only by a verified settlement (webhook / status poll) — see araf service.
    return pay.status === "failed" ? "failed" : "pending";
  }
  const adapter = adapters[pay.provider as Exclude<ProviderId, "araf">];
  if (pay.provider === "bank_transfer") return "pending";
  try {
    const result = await adapter.verify(pay);
    await logAttempt({ payment_id: pay.id, order_id: pay.order_id, provider: pay.provider, operation: "verify", status: result.status, response: result.raw });
    if (result.status === "success") {
      if (result.amountMinor === null || !result.currency) return "error";
      const { data, error } = await db.rpc("confirm_payment", {
        p_reference: reference,
        p_amount_minor: result.amountMinor,
        p_currency: result.currency,
        p_provider_txn_id: result.providerTransactionId,
        p_channel: result.channel,
        p_source: source,
      });
      if (error) throw error;
      return (data as { status: VerifyOutcome }).status === "confirmed" ? "confirmed" : (data as { status: VerifyOutcome }).status;
    }
    if (result.status === "failed" || result.status === "abandoned" || result.status === "reversed") {
      await db.rpc("fail_payment", { p_reference: reference, p_reason: result.message ?? `Provider status: ${result.status}`, p_status: result.status === "abandoned" ? "abandoned" : result.status });
      return "failed";
    }
    if (result.status === "not_found") return "pending";
    await db.from("payments").update({ status: "pending" }).eq("id", pay.id).eq("status", "initiated");
    return "pending";
  } catch (e) {
    logger.error("payment.verify_failed", { reference, provider: pay.provider, error: (e as Error).message });
    return "error";
  }
}

/** Generic webhook handler: authenticate → deduplicate → re-verify via API → apply. */
export async function handleProviderWebhook(provider: "paystack" | "flutterwave", rawBody: string, headers: Headers) {
  const db = createAdminClient();
  const parsed = await adapters[provider].parseWebhook(rawBody, headers);
  if (!parsed.valid) {
    logger.warn("webhook.rejected", { provider, reason: parsed.reason });
    return { status: 401 as const };
  }
  const { error: dupErr } = await db.from("payment_events").insert({
    provider,
    event_id: parsed.eventId,
    event_type: parsed.eventType,
    reference: parsed.reference,
    signature_valid: true,
    payload_redacted: redact(parsed.payload),
  });
  if (dupErr) {
    if (dupErr.code === "23505") return { status: 200 as const, duplicate: true };
    throw dupErr;
  }
  let outcome: VerifyOutcome | "ignored" = "ignored";
  if (parsed.reference && /charge|payment|transfer/i.test(parsed.eventType)) {
    outcome = await verifyAndApply(parsed.reference, "webhook");
  }
  await db
    .from("payment_events")
    .update({ process_status: outcome === "error" ? "failed" : outcome === "ignored" ? "ignored" : "processed", processed_at: new Date().toISOString() })
    .eq("provider", provider)
    .eq("event_id", parsed.eventId);
  // Return 5xx on transient failure so the provider retries.
  return { status: outcome === "error" ? (500 as const) : (200 as const) };
}

/** Process an approved refund through the provider (or record a manual transfer) and settle it in the DB. */
export async function processApprovedRefund(refundId: string, manualReference?: string) {
  const db = createAdminClient();
  const { data: refund } = await db.from("refunds").select("*, payments(*)").eq("id", refundId).single();
  if (!refund || refund.status !== "approved") throw new Error("Refund is not approved");
  if (refund.method === "manual_transfer") {
    if (!manualReference) throw new Error("Bank transfer reference required");
    const { error } = await db.rpc("complete_refund", { p_refund_id: refundId, p_success: true, p_provider_refund_id: manualReference });
    if (error) throw error;
    return { ok: true };
  }
  const pay = refund.payments as PaymentRecord;
  const adapter = adapterFor(pay.provider);
  if (!adapter?.refund) throw new Error("This provider does not support refunds");
  await db.from("refunds").update({ status: "processing" }).eq("id", refundId);
  const res = await adapter.refund(pay, refund.amount_minor);
  await logAttempt({ payment_id: pay.id, order_id: pay.order_id, provider: pay.provider, operation: "refund", status: res.ok ? "ok" : "error", response: res });
  const { error } = await db.rpc("complete_refund", {
    p_refund_id: refundId,
    p_success: res.ok,
    p_provider_refund_id: res.providerRefundId ?? null,
    p_failure: res.error ?? null,
  });
  if (error) throw error;
  return res;
}
