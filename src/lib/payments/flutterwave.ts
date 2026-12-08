import "server-only";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { minorToMajorString, parseMajorToMinor } from "@/lib/money";
import { providerFetch } from "./http";
import { PaymentProviderError, type PaymentAdapter, type VerifyResult } from "./types";

/**
 * Flutterwave (v3) adapter — Standard hosted checkout (/v3/payments → link), verification by tx_ref,
 * `verif-hash` webhook secret, refunds. Flutterwave amounts are MAJOR units; they are converted with
 * string arithmetic (no floats). Reference: https://developer.flutterwave.com/docs
 */
const BASE = "https://api.flutterwave.com/v3";

function key() {
  const k = env().FLUTTERWAVE_SECRET_KEY;
  if (!k) throw new PaymentProviderError("flutterwave", "FLUTTERWAVE_SECRET_KEY is not configured");
  return k;
}

type FlwEnvelope<T> = { status: string; message: string; data: T };

export const flutterwave: PaymentAdapter = {
  id: "flutterwave",
  isConfigured: () => Boolean(env().FLUTTERWAVE_SECRET_KEY && env().FLUTTERWAVE_WEBHOOK_HASH),

  async initialize({ order, payment, returnUrl }) {
    const { status, body } = await providerFetch<FlwEnvelope<{ link: string }>>("flutterwave", `${BASE}/payments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        tx_ref: payment.reference,
        amount: minorToMajorString(payment.amount_minor),
        currency: payment.currency,
        redirect_url: returnUrl,
        customer: { email: order.email, phonenumber: order.phone, name: order.full_name },
        customizations: { title: "Dear and Daily", description: `Order ${order.order_number}` },
        meta: { order_number: order.order_number },
      }),
    });
    if (status >= 400 || body.status !== "success" || !body.data?.link) {
      throw new PaymentProviderError("flutterwave", body.message || "initialisation failed", status);
    }
    return { kind: "redirect", url: body.data.link };
  },

  async verify(payment): Promise<VerifyResult> {
    const { status, body } = await providerFetch<
      FlwEnvelope<{ id: number; tx_ref: string; status: string; amount: number; charged_amount?: number; currency: string; payment_type?: string }>
    >("flutterwave", `${BASE}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(payment.reference)}`, {
      headers: { Authorization: `Bearer ${key()}` },
    });
    if (status === 404 || (body.status === "error" && /no transaction/i.test(body.message))) {
      return { status: "not_found", amountMinor: null, currency: null, providerTransactionId: null, channel: null, raw: body };
    }
    if (status >= 400 || !body.data) throw new PaymentProviderError("flutterwave", body.message || "verify failed", status);
    const d = body.data;
    if (d.tx_ref !== payment.reference) throw new PaymentProviderError("flutterwave", "reference mismatch");
    const map: Record<string, VerifyResult["status"]> = { successful: "success", failed: "failed", cancelled: "abandoned" };
    return {
      status: map[d.status] ?? "pending",
      amountMinor: parseMajorToMinor(String(d.amount)),
      currency: d.currency,
      providerTransactionId: String(d.id),
      channel: d.payment_type ?? null,
      raw: body,
    };
  },

  async parseWebhook(rawBody, headers) {
    const sent = headers.get("verif-hash");
    const expected = env().FLUTTERWAVE_WEBHOOK_HASH;
    if (!sent || !expected) return { valid: false, reason: "missing verif-hash or secret" };
    const a = Buffer.from(sent);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return { valid: false, reason: "bad verif-hash" };
    const evt = JSON.parse(rawBody) as { event?: string; type?: string; data?: { id?: number; tx_ref?: string; txRef?: string } };
    const reference = evt.data?.tx_ref ?? evt.data?.txRef ?? null;
    const type = evt.event ?? evt.type ?? "unknown";
    return { valid: true, eventId: `${type}:${evt.data?.id ?? reference}`, eventType: type, reference, payload: evt };
  },

  async refund(payment, amountMinor) {
    if (!payment.provider_transaction_id) return { ok: false, error: "missing transaction id" };
    const { status, body } = await providerFetch<FlwEnvelope<{ id: number; status: string }>>(
      "flutterwave",
      `${BASE}/transactions/${encodeURIComponent(payment.provider_transaction_id)}/refund`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ amount: minorToMajorString(amountMinor) }),
      },
    );
    if (status >= 400 || body.status !== "success") return { ok: false, error: body.message };
    return { ok: true, providerRefundId: String(body.data.id), pending: body.data.status !== "completed" };
  },
};
