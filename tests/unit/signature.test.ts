import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { signPayload, verifySignature, SIGNATURE_TOLERANCE_SECONDS } from "@/lib/payments/araf/signature";
import { paystack } from "@/lib/payments/paystack";
import { flutterwave } from "@/lib/payments/flutterwave";

const SECRET = "unit-test-araf-webhook-secret";
const body = JSON.stringify({ eventId: "evt_1", externalSessionId: "sim_1", status: "settled" });

describe("ARAF simulator webhook signatures", () => {
  it("accepts a fresh, correctly signed body", () => expect(verifySignature(SECRET, body, signPayload(SECRET, body)).ok).toBe(true));
  it("rejects a tampered body", () => expect(verifySignature(SECRET, body.replace("settled", "approved"), signPayload(SECRET, body)).ok).toBe(false));
  it("rejects the wrong secret", () => expect(verifySignature(SECRET, body, signPayload("other", body)).ok).toBe(false));
  it("rejects missing or malformed headers", () => {
    expect(verifySignature(SECRET, body, null).ok).toBe(false);
    expect(verifySignature(SECRET, body, "garbage").ok).toBe(false);
  });
  it("rejects replays outside the tolerance window", () => {
    const old = Math.floor(Date.now() / 1000) - SIGNATURE_TOLERANCE_SECONDS - 5;
    const r = verifySignature(SECRET, body, signPayload(SECRET, body, old));
    expect(r).toEqual({ ok: false, reason: "stale timestamp" });
  });
});

describe("gateway webhook signatures", () => {
  const raw = JSON.stringify({ event: "charge.success", data: { id: 42, reference: "CUL-REF-1" } });
  it("Paystack: valid HMAC-SHA512 accepted and the reference extracted", async () => {
    const sig = createHmac("sha512", process.env.PAYSTACK_SECRET_KEY!).update(raw).digest("hex");
    const r = await paystack.parseWebhook(raw, new Headers({ "x-paystack-signature": sig }));
    expect(r.valid).toBe(true);
    if (r.valid) expect(r.reference).toBe("CUL-REF-1");
  });
  it("Paystack: wrong or missing signature rejected", async () => {
    expect((await paystack.parseWebhook(raw, new Headers({ "x-paystack-signature": "00".repeat(64) }))).valid).toBe(false);
    expect((await paystack.parseWebhook(raw, new Headers())).valid).toBe(false);
  });
  it("Flutterwave: verif-hash must match the configured secret hash", async () => {
    const fw = JSON.stringify({ event: "charge.completed", data: { id: 7, tx_ref: "CUL-REF-2" } });
    expect((await flutterwave.parseWebhook(fw, new Headers({ "verif-hash": process.env.FLUTTERWAVE_WEBHOOK_HASH! }))).valid).toBe(true);
    expect((await flutterwave.parseWebhook(fw, new Headers({ "verif-hash": "nope" }))).valid).toBe(false);
  });
});
