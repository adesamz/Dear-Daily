import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { providerFetch } from "./http";
import { PaymentProviderError, type PaymentAdapter, type VerifyResult } from "./types";

/**
 * Paystack adapter — hosted checkout (transaction/initialize → authorization_url), server-side verification
 * (transaction/verify), HMAC-SHA512 webhook signatures (x-paystack-signature) and refunds.
 * Amounts are sent and received in kobo. Reference: https://paystack.com/docs/api/
 */
const BASE = "https://api.paystack.co";

function key() {
  const k = env().PAYSTACK_SECRET_KEY;
  if (!k) throw new PaymentProviderError("paystack", "PAYSTACK_SECRET_KEY is not configured");
  return k;
}

type PaystackEnvelope<T> = { status: boolean; message: string; data: T };

export const paystack: PaymentAdapter = {
  id: "paystack",
  isConfigured: () => Boolean(env().PAYSTACK_SECRET_KEY),

  async initialize({ order, payment, returnUrl }) {
    const { status, body } = await providerFetch<PaystackEnvelope<{ authorization_url: string; reference: string }>>(
      "paystack",
      `${BASE}/transaction/initialize`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          email: order.email,
          amount: payment.amount_minor,
          currency: payment.currency,
          reference: payment.reference,
          callback_url: returnUrl,
          metadata: { order_number: order.order_number, order_id: order.id, cancel_action: returnUrl },
        }),
      },
    );
    if (status >= 400 || !body.status || !body.data?.authorization_url) {
      throw new PaymentProviderError("paystack", body.message || "initialisation failed", status);
    }
    return { kind: "redirect", url: body.data.authorization_url };
  },

  async verify(payment): Promise<VerifyResult> {
    const { status, body } = await providerFetch<
      PaystackEnvelope<{ status: string; amount: number; currency: string; id: number; reference: string; channel: string; gateway_response?: string }>
    >("paystack", `${BASE}/transaction/verify/${encodeURIComponent(payment.reference)}`, {
      headers: { Authorization: `Bearer ${key()}` },
    });
    if (status === 404 || (!body.status && /not found/i.test(body.message))) {
      return { status: "not_found", amountMinor: null, currency: null, providerTransactionId: null, channel: null, raw: body };
    }
    if (status >= 400 || !body.data) throw new PaymentProviderError("paystack", body.message || "verify failed", status);
    const d = body.data;
    if (d.reference !== payment.reference) throw new PaymentProviderError("paystack", "reference mismatch");
    const map: Record<string, VerifyResult["status"]> = {
      success: "success",
      failed: "failed",
      abandoned: "abandoned",
      reversed: "reversed",
    };
    return {
      status: map[d.status] ?? "pending",
      amountMinor: Number.isSafeInteger(d.amount) ? d.amount : null,
      currency: d.currency,
      providerTransactionId: String(d.id),
      channel: d.channel ?? null,
      raw: body,
      message: d.gateway_response,
    };
  },

  async parseWebhook(rawBody, headers) {
    const sig = headers.get("x-paystack-signature");
    const secret = env().PAYSTACK_SECRET_KEY;
    if (!sig || !secret) return { valid: false, reason: "missing signature or secret" };
    const expected = createHmac("sha512", secret).update(rawBody).digest("hex");
    const a = Buffer.from(sig, "hex");
    const b = Buffer.from(expected, "hex");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return { valid: false, reason: "bad signature" };
    const evt = JSON.parse(rawBody) as { event: string; data: { id?: number; reference?: string; transaction_reference?: string; transaction?: { reference?: string } } };
    const reference = evt.data?.reference ?? evt.data?.transaction?.reference ?? evt.data?.transaction_reference ?? null;
    return {
      valid: true,
      eventId: `${evt.event}:${evt.data?.id ?? reference}`,
      eventType: evt.event,
      reference,
      payload: evt,
    };
  },

  async refund(payment, amountMinor) {
    const { status, body } = await providerFetch<PaystackEnvelope<{ id: number; status: string }>>("paystack", `${BASE}/refund`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ transaction: payment.reference, amount: amountMinor }),
    });
    if (status >= 400 || !body.status) return { ok: false, error: body.message };
    return { ok: true, providerRefundId: String(body.data.id), pending: body.data.status !== "processed" };
  },
};
