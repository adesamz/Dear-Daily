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
import { arafEligibility, arafIneligibilityMessage, type ArafEligibility } from "./araf/eligibility";
import { arafAccessDecision, arafOwnershipRequired, linkTokenHash as hashLinkToken } from "./araf/customer-link";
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
/** The signed-in owner of an order, for Pay with ARAF only. The raw token is handed to the browser and never stored. */
export type ArafOwner = { customerReference: string; linkToken: string };

export async function startPayment(orderId: string, provider: ProviderId, owner?: ArafOwner): Promise<StartPaymentResult> {
  const db = createAdminClient();
  const environment = env().PAYMENT_ENVIRONMENT;
  if (!providerReady(provider)) return { kind: "error", message: "This payment method is not available right now." };

  const { data: order } = await db
    .from("orders")
    .select("id, user_id, order_number, email, phone, full_name, total_minor, delivery_fee_minor, tax_minor, discount_minor, currency, tracking_token, payment_status, fulfilment_status, environment")
    .eq("id", orderId)
    .single();
  if (!order) return { kind: "error", message: "Order not found." };
  if (order.environment !== environment) return { kind: "error", message: "This order belongs to a different payment environment." };

  // Pay with ARAF is for signed-in customers only, and in sandbox only once ownership linking is confirmed.
  if (provider === "araf") {
    const mode = env().ARAF_MODE;
    const linkingEnabled = env().ARAF_CUSTOMER_LINKING_CONTRACT === "true";
    const access = arafAccessDecision({
      signedIn: arafOwnershipRequired(mode, linkingEnabled) ? Boolean(owner) : Boolean(order.user_id),
      provider,
      linkingEnabled,
      sandbox: mode === "sandbox",
    });
    if (!access.allowed) return { kind: "error", message: access.message };
    if (arafOwnershipRequired(mode, linkingEnabled) && !owner) {
      return { kind: "error", message: "This Pay with ARAF checkout could not be linked to your account. Please try again." };
    }
  }

  // Pay with ARAF's contract has no fee, tax or discount fields. An ineligible order is refused before any
  // payment row exists, with the reason. The order total is never altered to fit.
  if (provider === "araf") {
    const eligibility = await arafOrderEligibility(db, order);
    if (!eligibility.eligible) return { kind: "error", message: arafIneligibilityMessage(eligibility.reasons) };
  }

  // Reuse an active order-specific ARAF session after a browser return/retry. The API also
  // enforces duplicate protection, but this avoids creating an unnecessary local payment attempt.
  if (provider === "araf" && env().ARAF_MODE === "sandbox" && !owner) {
    const { data: existing } = await db
      .from("araf_checkout_sessions")
      .select("checkout_url, expires_at, checkout_status, payments(reference)")
      .eq("order_id", orderId)
      .in("checkout_status", ["pending", "in_progress"])
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const payment = existing?.payments as unknown as { reference: string } | null;
    if (existing?.checkout_url && payment?.reference) return { kind: "redirect", url: existing.checkout_url, reference: payment.reference };
  }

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
  const returnUrl = `${siteUrl()}/checkout/confirmation?order=${encodeURIComponent(order.order_number)}&t=${order.tracking_token}&ref=${encodeURIComponent(reference)}`;

  try {
    let result: InitializeResult;
    if (provider === "araf") {
      result = await startArafSession(order as OrderForPayment, pay, returnUrl, owner);
    } else {
      result = await adapters[provider].initialize({ order: order as OrderForPayment, payment: pay, returnUrl });
    }
    await logAttempt({ payment_id: pay.id, order_id: orderId, provider, operation: "initialize", status: "ok" });
    return result.kind === "redirect" ? { kind: "redirect", url: result.url, reference } : { kind: "instructions", reference };
  } catch (e) {
    logger.error("payment.initialize_failed", { provider, order: order.order_number, error: (e as Error).message });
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
    return {
      kind: "error",
      message: e instanceof ArafUnavailableError ? "Pay with ARAF is not available right now." : "We couldn't reach the payment provider. Please try again.",
    };
  }
}

async function arafOrderEligibility(
  db: ReturnType<typeof createAdminClient>,
  order: { id: string; total_minor: number; delivery_fee_minor: number | null; tax_minor: number | null; discount_minor: number | null },
): Promise<ArafEligibility> {
  const { data: items, error } = await db.from("order_items").select("unit_price_minor, quantity").eq("order_id", order.id);
  if (error || !items?.length) return { eligible: false, reasons: ["total_mismatch"] };
  const itemsTotalMinor = items.reduce((sum, item) => sum + Number(item.unit_price_minor) * Number(item.quantity), 0);
  return arafEligibility({
    itemsTotalMinor,
    deliveryFeeMinor: Number(order.delivery_fee_minor ?? 0),
    taxMinor: Number(order.tax_minor ?? 0),
    discountMinor: Number(order.discount_minor ?? 0),
    totalMinor: Number(order.total_minor),
  });
}

async function startArafSession(order: OrderForPayment, payment: PaymentRecord, returnUrl: string, owner: ArafOwner | undefined): Promise<InitializeResult> {
  // The local simulator does not use customer linking, so it must not require ownership fields (or the HMAC
  // secret used to derive them) when linking is disabled. Sandbox/live still require a verified owner.
  const mode = env().ARAF_MODE;
  const linkingEnabled = env().ARAF_CUSTOMER_LINKING_CONTRACT === "true";
  const ownerRequired = arafOwnershipRequired(mode, linkingEnabled);
  if (ownerRequired && !owner) throw new ArafUnavailableError("Pay with ARAF requires a signed-in customer");
  const db = createAdminClient();
  const client = arafClient();
  const vendorReference = env().ARAF_VENDOR_REFERENCE.trim();
  if (!vendorReference) throw new ArafUnavailableError("Pay with ARAF vendor reference is not configured");
  const { data: session, error } = await db
    .from("araf_checkout_sessions")
    .insert({ order_id: order.id, payment_id: payment.id, environment: client.environment })
    .select("id")
    .single();
  if (error) throw error;
  const { data: items, error: itemsError } = await db.from("order_items").select("product_name, variant_name, quantity, unit_price_minor, sku, category_id").eq("order_id", order.id);
  if (itemsError || !items?.length) throw new ArafUnavailableError("The order items could not be prepared for Pay with ARAF");
  const categoryIds = [...new Set(items.map((item) => item.category_id).filter((id): id is string => !!id))];
  const { data: categories, error: categoriesError } = categoryIds.length
    ? await db.from("categories").select("id, slug").in("id", categoryIds)
    : { data: [], error: null };
  if (categoriesError) throw new ArafUnavailableError("The product categories could not be validated for Pay with ARAF");
  const categorySlug = new Map((categories ?? []).map((category) => [category.id, category.slug]));
  const arafItems = items.map((item) => {
    const category = item.category_id ? categorySlug.get(item.category_id) : null;
    if (!category || !item.sku) throw new ArafUnavailableError("Every Pay with ARAF item must have an eligible category and SKU");
    return {
      sku: item.sku,
      name: `${item.product_name} ${item.variant_name}`,
      quantity: item.quantity,
      unitPriceMinor: item.unit_price_minor,
      category,
      vendorReference,
    };
  });
  // Pay with ARAF requires amount = Σ(unit_amount × quantity). Delivery fees, tax and discounts cannot be
  // expressed in the current contract, so such orders are refused here rather than sent with a mismatch.
  const itemsTotal = items.reduce((sum, item) => sum + Number(item.unit_price_minor) * item.quantity, 0);
  if (itemsTotal !== Number(payment.amount_minor)) throw new ArafUnavailableError("Pay with ARAF does not support this order's fees or discounts yet");
  const created = await client.createSession({
    sessionId: session.id,
    orderNumber: order.order_number,
    amountMinor: payment.amount_minor,
    currency: payment.currency,
    customer: { name: order.full_name, email: order.email, phone: order.phone },
    items: arafItems,
    ...(owner
      ? { customerReference: owner.customerReference, linkTokenHash: hashLinkToken(owner.linkToken) }
      : {}),
    returnUrl,
    cancelUrl: `${siteUrl()}/checkout/payment?order=${encodeURIComponent(order.order_number)}&t=${encodeURIComponent(order.tracking_token)}`,
  });
  if (client.environment === "sandbox") {
    if (!created.applicationReference || !created.partnerId) throw new ArafUnavailableError("Pay with ARAF returned incomplete application references");
    const { error: saveError } = await db.rpc("araf_checkout_started", {
      p_session_id: session.id,
      p_external_session_id: created.externalSessionId,
      p_application_reference: created.applicationReference,
      p_partner_id: created.partnerId,
      p_checkout_url: created.checkoutUrl,
      p_expires_at: created.expiresAt,
    });
    if (saveError) throw saveError;
  } else {
    // Local simulator only; it is disabled in production and is never the sandbox integration path.
    await db.from("araf_checkout_sessions").update({ external_session_id: created.externalSessionId, checkout_url: created.checkoutUrl, expires_at: created.expiresAt }).eq("id", session.id);
    await db.rpc("araf_apply_status", { p_session_id: session.id, p_to: "application_pending", p_source: "simulator", p_data: {} });
  }
  // The raw token travels only in the URL fragment, which browsers never send to a server. It exists only
  // when linking is enabled; the simulator has no link token and must not append an empty fragment.
  return {
    kind: "redirect",
    url: owner ? `${created.checkoutUrl}#link=${encodeURIComponent(owner.linkToken)}` : created.checkoutUrl,
  };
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
