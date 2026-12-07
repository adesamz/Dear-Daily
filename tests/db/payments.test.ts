/**
 * Payment verification, webhook authentication / de-duplication, amount checks and refunds.
 * The real webhook handler and verification service are exercised; only Paystack's HTTP API is mocked.
 */
import { describe, it, expect, afterAll, afterEach } from "vitest";
import { createHmac } from "node:crypto";
import { admin, dbAvailable, testProduct, placeOrder, createPayment, archiveTestProducts, userClient } from "../support/db";
import { mockPaystack } from "../support/paystack-mock";
import { handleProviderWebhook, verifyAndApply } from "@/lib/payments/service";

const up = await dbAvailable();
const d = up ? describe : describe.skip;
let restore: (() => void) | undefined;
afterEach(() => restore?.());
afterAll(archiveTestProducts);

function signedEvent(reference: string, id = Math.floor(Math.random() * 1e9)) {
  const body = JSON.stringify({ event: "charge.success", data: { id, reference, status: "success" } });
  const sig = createHmac("sha512", process.env.PAYSTACK_SECRET_KEY!).update(body).digest("hex");
  return { body, headers: new Headers({ "x-paystack-signature": sig }) };
}

async function orderWithPayment(qty = 2) {
  const p = await testProduct({ qty: 10, priceMinor: 280000 });
  const order = await placeOrder([{ variant_id: p.variantId, quantity: qty }]);
  const pay = await createPayment(order.order_id, "paystack");
  return { p, order, pay };
}
const orderRow = async (id: string) => (await admin().from("orders").select("payment_status, fulfilment_status, total_minor").eq("id", id).single()).data!;

d("payment verification (§32: verification succeeds)", () => {
  it("a signed webhook is re-verified with the provider API, then the order is paid and stock committed", async () => {
    const { p, order, pay } = await orderWithPayment(2);
    const m = mockPaystack(() => ({ status: "success", amount: order.total_minor }));
    restore = m.restore;
    const ev = signedEvent(pay.reference);
    const res = await handleProviderWebhook("paystack", ev.body, ev.headers);
    expect(res.status).toBe(200);
    expect(m.calls.some((u) => u.includes(`/transaction/verify/${pay.reference}`))).toBe(true);
    expect(await orderRow(order.order_id)).toMatchObject({ payment_status: "paid", fulfilment_status: "payment_confirmed" });
    const { data: b } = await admin().from("inventory_batches").select("qty_sold, qty_reserved").eq("variant_id", p.variantId);
    expect(b!.reduce((n, x) => n + x.qty_sold, 0)).toBe(2);
    expect(b!.reduce((n, x) => n + x.qty_reserved, 0)).toBe(0);
  });

  it("rejects webhooks with a bad signature without touching the order", async () => {
    const { order, pay } = await orderWithPayment();
    const m = mockPaystack(() => ({ status: "success", amount: order.total_minor }));
    restore = m.restore;
    const ev = signedEvent(pay.reference);
    const res = await handleProviderWebhook("paystack", ev.body, new Headers({ "x-paystack-signature": "ab".repeat(64) }));
    expect(res.status).toBe(401);
    expect(m.calls.length).toBe(0);
    expect((await orderRow(order.order_id)).payment_status).toBe("unpaid");
  });
});

d("failed payments (§32: failed payments stay unpaid)", () => {
  it("a provider-reported failure never marks the order paid and keeps it payable", async () => {
    const { order, pay } = await orderWithPayment();
    const m = mockPaystack(() => ({ status: "failed", amount: order.total_minor }));
    restore = m.restore;
    expect(await verifyAndApply(pay.reference, "return")).toBe("failed");
    const o = await orderRow(order.order_id);
    expect(o.payment_status).not.toBe("paid");
    expect(o.fulfilment_status).toBe("pending_payment");
    const { data: payment } = await admin().from("payments").select("status").eq("reference", pay.reference).single();
    expect(payment!.status).toBe("failed");
  });

  it("a browser 'success' redirect alone does nothing: only the provider's answer counts", async () => {
    const { order, pay } = await orderWithPayment();
    const m = mockPaystack(() => ({ status: "abandoned", amount: order.total_minor }));
    restore = m.restore;
    await verifyAndApply(pay.reference, "return");
    expect((await orderRow(order.order_id)).payment_status).not.toBe("paid");
  });
});

d("duplicate webhooks (§32: don't duplicate orders)", () => {
  it("the same event delivered three times is processed once", async () => {
    const { p, order, pay } = await orderWithPayment(3);
    const m = mockPaystack(() => ({ status: "success", amount: order.total_minor }));
    restore = m.restore;
    const ev = signedEvent(pay.reference);
    const results = [];
    for (let i = 0; i < 3; i++) results.push(await handleProviderWebhook("paystack", ev.body, ev.headers));
    expect(results.filter((r) => "duplicate" in r && r.duplicate).length).toBe(2);
    const { count: events } = await admin().from("payment_events").select("id", { count: "exact", head: true }).eq("reference", pay.reference);
    expect(events).toBe(1);
    const { count: orders } = await admin().from("orders").select("id", { count: "exact", head: true }).eq("id", order.order_id);
    expect(orders).toBe(1);
    const { data: b } = await admin().from("inventory_batches").select("qty_sold").eq("variant_id", p.variantId);
    expect(b!.reduce((n, x) => n + x.qty_sold, 0)).toBe(3);
  });

  it("a different event for an already-confirmed payment is a no-op", async () => {
    const { p, order, pay } = await orderWithPayment(1);
    const m = mockPaystack(() => ({ status: "success", amount: order.total_minor }));
    restore = m.restore;
    const first = signedEvent(pay.reference);
    const second = signedEvent(pay.reference);
    await handleProviderWebhook("paystack", first.body, first.headers);
    await handleProviderWebhook("paystack", second.body, second.headers);
    expect(await verifyAndApply(pay.reference, "reconcile")).toBe("already_confirmed");
    const { data: b } = await admin().from("inventory_batches").select("qty_sold").eq("variant_id", p.variantId);
    expect(b!.reduce((n, x) => n + x.qty_sold, 0)).toBe(1);
  });
});

d("amount checks (§32: incorrect amounts are rejected)", () => {
  it("an underpayment is flagged for reconciliation and the order stays unpaid", async () => {
    const { order, pay } = await orderWithPayment();
    const m = mockPaystack(() => ({ status: "success", amount: order.total_minor - 100 }));
    restore = m.restore;
    expect(await verifyAndApply(pay.reference, "webhook")).toBe("amount_mismatch");
    expect((await orderRow(order.order_id)).payment_status).not.toBe("paid");
    const { data: payment } = await admin().from("payments").select("id, status").eq("reference", pay.reference).single();
    expect(payment!.status).toBe("amount_mismatch");
    const { count } = await admin().from("payment_reconciliations").select("id", { count: "exact", head: true }).eq("payment_id", payment!.id).eq("result", "amount_mismatch");
    expect(count).toBeGreaterThan(0);
  });

  it("a payment in the wrong currency is not accepted", async () => {
    const { order, pay } = await orderWithPayment();
    const m = mockPaystack(() => ({ status: "success", amount: order.total_minor, currency: "USD" }));
    restore = m.restore;
    expect(await verifyAndApply(pay.reference, "webhook")).not.toBe("confirmed");
    expect((await orderRow(order.order_id)).payment_status).not.toBe("paid");
  });
});

d("bank transfers", () => {
  it("an uploaded receipt only marks the payment pending — a finance officer must verify the exact amount", async () => {
    const p = await testProduct({ qty: 5 });
    const order = await placeOrder([{ variant_id: p.variantId, quantity: 1 }], { payment_method: "bank_transfer" });
    const pay = await createPayment(order.order_id, "bank_transfer");
    await admin().rpc("mark_payment_pending", { p_reference: pay.reference, p_receipt_path: "receipts/test.png" });
    expect((await orderRow(order.order_id)).payment_status).not.toBe("paid");
    const finance = await userClient(["finance_officer"]);
    const wrong = await finance.sb.rpc("verify_bank_transfer", { p_payment_id: pay.id, p_amount_minor: order.total_minor - 1, p_bank_reference: "STMT-1", p_note: null });
    expect((wrong.data as { status: string }).status).toBe("amount_mismatch");
    expect((await orderRow(order.order_id)).payment_status).not.toBe("paid");
  });
});

d("refunds (§32: refunds are recorded)", () => {
  it("request → approve → complete records the refund, updates the order and keeps an audit trail", async () => {
    const { order, pay } = await orderWithPayment(2);
    const m = mockPaystack(() => ({ status: "success", amount: order.total_minor }));
    restore = m.restore;
    await verifyAndApply(pay.reference, "webhook");
    const finance = await userClient(["finance_officer"]);
    const req = await finance.sb.rpc("request_refund", { p_order_id: order.order_id, p_amount_minor: 280000, p_reason: "One tub damaged (test)", p_method: "provider" });
    expect(req.error).toBeNull();
    const tooMuch = await finance.sb.rpc("request_refund", { p_order_id: order.order_id, p_amount_minor: order.total_minor, p_reason: "excess", p_method: "provider" });
    expect(tooMuch.error?.message).toMatch(/REFUND_EXCEEDS_PAYMENT/);
    const refundId = (req.data as { id: string }).id;
    expect((await finance.sb.rpc("approve_refund", { p_refund_id: refundId })).error).toBeNull();
    expect((await finance.sb.rpc("complete_refund", { p_refund_id: refundId, p_success: true, p_provider_refund_id: "RF-TEST-1", p_failure: null })).error).toBeNull();
    const { data: r } = await admin().from("refunds").select("status, amount_minor, provider_refund_id").eq("id", refundId).single();
    expect(r).toMatchObject({ status: "succeeded", amount_minor: 280000, provider_refund_id: "RF-TEST-1" });
    expect((await orderRow(order.order_id)).payment_status).toBe("partially_refunded");
    const { count } = await admin().from("order_status_history").select("id", { count: "exact", head: true }).eq("order_id", order.order_id).eq("to_status", "partially_refunded");
    expect(count).toBe(1);
  });

  it("staff without refund permissions can't request one", async () => {
    const { order } = await orderWithPayment(1);
    const marketing = await userClient(["marketing_officer"]);
    const r = await marketing.sb.rpc("request_refund", { p_order_id: order.order_id, p_amount_minor: 100, p_reason: "x", p_method: "provider" });
    expect(r.error).not.toBeNull();
  });
});
