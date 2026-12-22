/**
 * Pay with ARAF (SIMULATOR). Approval is not payment: goods are released only by a verified settlement
 * event for the exact order amount. Exercises startPayment → signed webhooks → araf_apply_status.
 */
import { describe, it, expect, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { admin, dbAvailable, testProduct, placeOrder, archiveTestProducts } from "../support/db";
import { startPayment } from "@/lib/payments/service";
import { handleArafWebhook } from "@/lib/payments/araf/service";
import { signPayload } from "@/lib/payments/araf/signature";

const up = await dbAvailable();
const d = up ? describe : describe.skip;
afterAll(archiveTestProducts);

async function arafOrder() {
  // The seed sets an ARAF minimum of ₦15,000, so buy 6 × ₦2,800.
  const p = await testProduct({ qty: 10, priceMinor: 280000, araf: true });
  const order = await placeOrder([{ variant_id: p.variantId, quantity: 6 }], { payment_method: "araf" });
  const started = await startPayment(order.order_id, "araf");
  expect(started.kind).toBe("redirect");
  const { data: s } = await admin().from("araf_checkout_sessions").select("id, external_session_id, environment").eq("order_id", order.order_id).single();
  expect(s!.environment).toBe("sandbox");
  return { p, order, session: s! };
}

async function send(externalSessionId: string, status: string, extra: Record<string, unknown> = {}, opts: { eventId?: string; secret?: string; ts?: number } = {}) {
  const body = JSON.stringify({ eventId: opts.eventId ?? `evt_${randomUUID()}`, externalSessionId, status, occurredAt: new Date().toISOString(), ...extra });
  const sig = signPayload(opts.secret ?? process.env.ARAF_WEBHOOK_SECRET!, body, opts.ts);
  return handleArafWebhook(body, new Headers({ "x-araf-signature": sig }));
}
const order = async (id: string) => (await admin().from("orders").select("payment_status, fulfilment_status, total_minor").eq("id", id).single()).data!;

d("ARAF (§32: approval without settlement doesn't release the order)", () => {
  it("application → approval → offer accepted leaves the order unpaid and unfulfilled", async () => {
    const { order: o, session } = await arafOrder();
    for (const st of ["application_in_progress", "offer_available", "offer_accepted", "settlement_pending"]) {
      expect((await send(session.external_session_id, st)).status).toBe(200);
    }
    const row = await order(o.order_id);
    expect(row.payment_status).not.toBe("paid");
    expect(row.fulfilment_status).toBe("pending_payment");
    const { data: s } = await admin().from("araf_checkout_sessions").select("status").eq("id", session.id).single();
    expect(s!.status).toBe("settlement_pending");
  });

  it("a decline fails the ARAF payment and the order stays unpaid", async () => {
    const { order: o, session } = await arafOrder();
    await send(session.external_session_id, "application_in_progress");
    await send(session.external_session_id, "declined");
    expect((await order(o.order_id)).payment_status).not.toBe("paid");
  });
});

d("ARAF (§32: verified settlement updates payment status)", () => {
  it("a signed settlement for the exact amount confirms payment", async () => {
    const { order: o, session } = await arafOrder();
    for (const st of ["application_in_progress", "offer_available", "offer_accepted"]) await send(session.external_session_id, st);
    const res = await send(session.external_session_id, "settled", { settlement: { reference: `SET-${randomUUID().slice(0, 8)}`, amountMinor: o.total_minor, currency: "NGN" } });
    expect(res.status).toBe(200);
    expect(await order(o.order_id)).toMatchObject({ payment_status: "paid", fulfilment_status: "payment_confirmed" });
  });

  it("the full Pay with ARAF journey, in the order its events arrive, ends paid", async () => {
    const { order: o, session } = await arafOrder();
    // created → eligible → submitted → under review → approved → booked → payment pending → payment confirmed
    for (const st of ["application_pending", "offer_available", "submitted", "under_review", "offer_accepted", "offer_accepted", "settlement_pending", "settlement_pending"]) {
      expect((await send(session.external_session_id, st)).status, st).toBe(200);
    }
    expect((await order(o.order_id)).payment_status).not.toBe("paid");
    const res = await send(session.external_session_id, "settled", { settlement: { reference: `SET-${randomUUID().slice(0, 8)}`, amountMinor: o.total_minor, currency: "NGN" } });
    expect(res.status).toBe(200);
    expect(await order(o.order_id)).toMatchObject({ payment_status: "paid", fulfilment_status: "payment_confirmed" });
  });

  it("a settlement for the wrong amount is not accepted as payment", async () => {
    const { order: o, session } = await arafOrder();
    for (const st of ["application_in_progress", "offer_available", "offer_accepted"]) await send(session.external_session_id, st);
    await send(session.external_session_id, "settled", { settlement: { reference: "SET-SHORT", amountMinor: o.total_minor - 50000, currency: "NGN" } });
    expect((await order(o.order_id)).payment_status).not.toBe("paid");
    const { data: pay } = await admin().from("payments").select("status").eq("order_id", o.order_id).eq("provider", "araf").single();
    expect(pay!.status).toBe("amount_mismatch");
  });

  it("settlement can't skip the approval steps, forged signatures and replays are rejected", async () => {
    const { order: o, session } = await arafOrder();
    // initiated → settled is not an allowed transition
    await send(session.external_session_id, "settled", { settlement: { reference: "SET-SKIP", amountMinor: o.total_minor, currency: "NGN" } });
    expect((await order(o.order_id)).payment_status).not.toBe("paid");
    expect((await send(session.external_session_id, "application_in_progress", {}, { secret: "forged" })).status).toBe(401);
    const stale = Math.floor(Date.now() / 1000) - 3600;
    expect((await send(session.external_session_id, "application_in_progress", {}, { ts: stale })).status).toBe(401);
    // the same event id twice is processed once
    const id = `evt_${randomUUID()}`;
    await send(session.external_session_id, "application_in_progress", {}, { eventId: id });
    const dup = await send(session.external_session_id, "application_in_progress", {}, { eventId: id });
    expect("duplicate" in dup && dup.duplicate).toBe(true);
  });
});
