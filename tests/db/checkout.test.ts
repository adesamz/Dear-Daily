/**
 * Pricing, promotions, order placement, FEFO stock, expiry, concurrency and cancellation.
 * Runs against the local Supabase stack (`npm run db:start && npm run db:reset`).
 */
import { describe, it, expect, afterAll } from "vitest";
import { admin, dbAvailable, testProduct, addBatch, sellable, placeOrder, orderPayload, archiveTestProducts, userClient, FIX } from "../support/db";

const up = await dbAvailable();
const d = up ? describe : describe.skip;
afterAll(archiveTestProducts);

d("server-side pricing (§32: correct totals)", () => {
  it("computes subtotal and total in kobo from database prices, ignoring anything the client sends", async () => {
    const p = await testProduct({ priceMinor: 280000 });
    const { data } = await admin().rpc("price_cart", { p_items: [{ variant_id: p.variantId, quantity: 2, unit_price_minor: 1 }], p_fulfilment: { method: "pickup", pickup_location_id: FIX.pickup } });
    expect(data.errors).toEqual([]);
    expect(data.subtotal_minor).toBe(560000);
    expect(data.total_minor).toBe(560000);
    expect(data.lines[0].unit_price_minor).toBe(280000);
  });

  it("adds the zone delivery fee for delivery orders", async () => {
    const p = await testProduct({ priceMinor: 280000 });
    const { data } = await admin().rpc("price_cart", { p_items: [{ variant_id: p.variantId, quantity: 2 }], p_fulfilment: { method: "delivery", zone_id: FIX.zone } });
    expect(data.delivery_fee_minor).toBe(150000);
    expect(data.total_minor).toBe(560000 + 150000);
  });
});

d("promotions (§32: valid applies, invalid rejected)", () => {
  it("applies a valid code server-side", async () => {
    const p = await testProduct({ priceMinor: 280000 });
    const { data } = await admin().rpc("price_cart", { p_items: [{ variant_id: p.variantId, quantity: 2 }], p_coupon_code: "WELCOME10", p_fulfilment: { method: "pickup", pickup_location_id: FIX.pickup }, p_email: `new-${Date.now()}@example.test` });
    expect(data.coupon.valid).toBe(true);
    expect(data.discount_minor).toBe(56000);
    expect(data.total_minor).toBe(504000);
  });

  it("rejects unknown codes and codes below their minimum spend, and place_order refuses them", async () => {
    const p = await testProduct({ priceMinor: 150000 });
    const unknown = await admin().rpc("price_cart", { p_items: [{ variant_id: p.variantId, quantity: 1 }], p_coupon_code: "NOT-A-CODE", p_fulfilment: { method: "pickup", pickup_location_id: FIX.pickup } });
    expect(unknown.data.coupon.valid).toBe(false);
    expect(unknown.data.discount_minor).toBe(0);
    const below = await admin().rpc("price_cart", { p_items: [{ variant_id: p.variantId, quantity: 1 }], p_coupon_code: "WELCOME10", p_fulfilment: { method: "pickup", pickup_location_id: FIX.pickup }, p_email: `x-${Date.now()}@example.test` });
    expect(below.data.coupon.valid).toBe(false);
    const placed = await admin().rpc("place_order", { p: orderPayload([{ variant_id: p.variantId, quantity: 1 }], { coupon_code: "NOT-A-CODE" }) });
    expect(placed.error?.message).toMatch(/COUPON_INVALID/);
  });
});

d("checkout (§32: checkout completes; idempotency)", () => {
  it("creates one order with reserved stock, and a retried request returns the same order", async () => {
    const p = await testProduct({ qty: 10 });
    const payload = orderPayload([{ variant_id: p.variantId, quantity: 3 }]);
    const first = await admin().rpc("place_order", { p: payload });
    expect(first.error).toBeNull();
    const again = await admin().rpc("place_order", { p: payload });
    expect(again.data.order_id).toBe(first.data.order_id);
    expect(again.data.existing).toBe(true);
    const { count } = await admin().from("orders").select("id", { count: "exact", head: true }).eq("idempotency_key", payload.idempotency_key);
    expect(count).toBe(1);
    expect(await sellable(p.variantId)).toBe(7);
    const { data: o } = await admin().from("orders").select("payment_status, fulfilment_status, total_minor, environment").eq("id", first.data.order_id).single();
    expect(o).toMatchObject({ payment_status: "unpaid", fulfilment_status: "pending_payment", total_minor: 3 * p.priceMinor, environment: "test" });
  });
});

d("expiry (§32: expired products can't be bought)", () => {
  it("never sells units from an expired batch", async () => {
    const p = await testProduct({ qty: 0 });
    await addBatch(p.variantId, 20, -1);
    expect(await sellable(p.variantId)).toBe(0);
    const { data } = await admin().rpc("price_cart", { p_items: [{ variant_id: p.variantId, quantity: 1 }], p_fulfilment: { method: "pickup", pickup_location_id: FIX.pickup } });
    expect(data.errors.length).toBeGreaterThan(0);
    const placed = await admin().rpc("place_order", { p: orderPayload([{ variant_id: p.variantId, quantity: 1 }]) });
    expect(placed.error?.message).toMatch(/CART_INVALID|INSUFFICIENT_STOCK/);
  });

  it("allocates first-expiry-first-out and skips held batches", async () => {
    const p = await testProduct({ qty: 0 });
    await addBatch(p.variantId, 2, 3); // expires first
    await addBatch(p.variantId, 5, 12);
    const { data: batches } = await admin().from("inventory_batches").select("id, expires_on").eq("variant_id", p.variantId).order("expires_on");
    await admin().from("inventory_batches").update({ quality_status: "quarantine" }).eq("id", batches![1].id);
    expect(await sellable(p.variantId)).toBe(2);
    await admin().from("inventory_batches").update({ quality_status: "released" }).eq("id", batches![1].id);
    await placeOrder([{ variant_id: p.variantId, quantity: 3 }]);
    const { data: after } = await admin().from("inventory_batches").select("expires_on, qty_available, qty_reserved").eq("variant_id", p.variantId).order("expires_on");
    expect(after![0]).toMatchObject({ qty_available: 0, qty_reserved: 2 });
    expect(after![1]).toMatchObject({ qty_available: 4, qty_reserved: 1 });
  });
});

d("concurrency (§32: concurrent checkout can't oversell)", () => {
  it("12 simultaneous orders for 5 units: exactly 5 succeed", async () => {
    const p = await testProduct({ qty: 5 });
    const results = await Promise.all(Array.from({ length: 12 }, () => admin().rpc("place_order", { p: orderPayload([{ variant_id: p.variantId, quantity: 1 }]) })));
    expect(results.filter((r) => !r.error).length).toBe(5);
    expect(results.filter((r) => r.error).every((r) => /INSUFFICIENT_STOCK|CART_INVALID/.test(r.error!.message))).toBe(true);
    expect(await sellable(p.variantId)).toBe(0);
    const { data: b } = await admin().from("inventory_batches").select("qty_available, qty_reserved").eq("variant_id", p.variantId);
    expect(b!.reduce((n, x) => n + x.qty_reserved, 0)).toBe(5);
  });
});

d("cancellation (§32: cancellation releases stock)", () => {
  it("staff cancellation returns reserved units to sellable stock", async () => {
    const p = await testProduct({ qty: 5 });
    const order = await placeOrder([{ variant_id: p.variantId, quantity: 3 }]);
    expect(await sellable(p.variantId)).toBe(2);
    const ops = await userClient(["operations_manager"]);
    const { error } = await ops.sb.rpc("cancel_order", { p_order_id: order.order_id, p_reason: "Customer request (test)" });
    expect(error).toBeNull();
    expect(await sellable(p.variantId)).toBe(5);
    const { data: o } = await admin().from("orders").select("fulfilment_status").eq("id", order.order_id).single();
    expect(o!.fulfilment_status).toBe("cancelled");
  });

  it("a signed-in customer can cancel their own unpaid order, but not someone else's", async () => {
    const p = await testProduct({ qty: 4 });
    const buyer = await userClient([]);
    const other = await userClient([]);
    const order = await placeOrder([{ variant_id: p.variantId, quantity: 2 }], { user_id: buyer.id });
    const denied = await other.sb.rpc("cancel_my_order", { p_order_id: order.order_id });
    expect(denied.error).not.toBeNull();
    expect(await sellable(p.variantId)).toBe(2);
    const ok = await buyer.sb.rpc("cancel_my_order", { p_order_id: order.order_id });
    expect(ok.error).toBeNull();
    expect(await sellable(p.variantId)).toBe(4);
  });
});
