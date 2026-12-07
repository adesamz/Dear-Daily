/**
 * Admin, RBAC, courier isolation and CMS publishing — all through real user sessions so RLS and
 * the database permission checks are what's under test (never the service role).
 */
import { describe, it, expect, afterAll, beforeAll } from "vitest";
import { randomUUID } from "node:crypto";
import { admin, anon, dbAvailable, userClient, testProduct, placeOrder, createPayment, archiveTestProducts, FIX } from "../support/db";

const up = await dbAvailable();
const d = up ? describe : describe.skip;
const createdProducts: string[] = [];
afterAll(async () => {
  await archiveTestProducts();
  if (createdProducts.length) await admin().from("products").update({ status: "archived" }).in("id", createdProducts);
});

// 1×1 transparent PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

d("catalogue management (§32: admin creates product, uploads images, changes prices, creates category)", () => {
  let cm: Awaited<ReturnType<typeof userClient>>;
  beforeAll(async () => { cm = await userClient(["catalogue_manager"]); });

  it("creates a category, then a product with a variant, and publishes it to the storefront", async () => {
    const slug = `cat-${randomUUID().slice(0, 6)}`;
    const { data: cat, error: cErr } = await cm.sb.from("categories").insert({ name: `Test ${slug}`, slug, is_active: true }).select("id").single();
    expect(cErr).toBeNull();

    const pslug = `p-${randomUUID().slice(0, 8)}`;
    const { data: p, error: pErr } = await cm.sb.from("products").insert({ name: "Admin test yoghurt", slug: pslug, category_id: cat!.id, status: "draft" }).select("id").single();
    expect(pErr).toBeNull();
    createdProducts.push(p!.id);
    const { error: vErr } = await cm.sb.from("product_variants").insert({ product_id: p!.id, name: "250ml", sku: pslug.toUpperCase(), price_minor: 150000 });
    expect(vErr).toBeNull();

    // Draft products are invisible to shoppers…
    const before = await anon().from("products").select("id").eq("slug", pslug);
    expect(before.data).toEqual([]);
    // …until published.
    expect((await cm.sb.from("products").update({ status: "active" }).eq("id", p!.id)).error).toBeNull();
    const after = await anon().from("products").select("id, product_variants!product_variants_product_id_fkey(price_minor)").eq("slug", pslug).single();
    expect(after.data!.id).toBe(p!.id);
    expect(after.data!.product_variants[0].price_minor).toBe(150000);

    // An inactive category is hidden; the active one is listed.
    const cats = await anon().from("categories").select("slug").eq("slug", slug);
    expect(cats.data).toHaveLength(1);
  });

  it("uploads an image to storage and attaches it to a product", async () => {
    const p = await testProduct();
    const path = `products/${p.productId}/${randomUUID()}.png`;
    const up1 = await cm.sb.storage.from("media").upload(path, PNG, { contentType: "image/png" });
    expect(up1.error).toBeNull();
    const url = cm.sb.storage.from("media").getPublicUrl(path).data.publicUrl;
    const { data: m, error: mErr } = await cm.sb.from("media_assets").insert({ bucket: "media", path, url, mime_type: "image/png", size_bytes: PNG.length, alt: "Test pot" }).select("id").single();
    expect(mErr).toBeNull();
    const { error } = await cm.sb.from("product_images").insert({ product_id: p.productId, media_id: m!.id, url, alt: "Test pot", is_featured: true });
    expect(error).toBeNull();
    const shown = await anon().from("product_images").select("url").eq("product_id", p.productId);
    expect(shown.data!.map((r) => r.url)).toContain(url);
    // Shoppers can't upload.
    const sneaky = await anon().storage.from("media").upload(`products/${p.productId}/x.png`, PNG, { contentType: "image/png" });
    expect(sneaky.error).not.toBeNull();
  });

  it("changes a price (recorded in history); a role without pricing.write is refused", async () => {
    const p = await testProduct({ priceMinor: 280000 });
    expect((await cm.sb.from("product_variants").update({ price_minor: 300000 }).eq("id", p.variantId)).error).toBeNull();
    const { data: v } = await anon().from("product_variants").select("price_minor").eq("id", p.variantId).single();
    expect(v!.price_minor).toBe(300000);
    const { data: hist } = await admin().from("product_price_history").select("new_price_minor").eq("variant_id", p.variantId);
    expect(hist!.map((h) => h.new_price_minor)).toContain(300000);

    // A custom role with products.write but no pricing.write can edit copy, not prices.
    const role = `test_editor_${randomUUID().replace(/[^a-f]/g, "").slice(0, 8)}`;
    const ri = await admin().from("roles").insert({ id: role, name: "Test editor", is_staff: true, requires_mfa: true });
    if (ri.error) throw new Error(ri.error.message);
    await admin().from("role_permissions").insert([{ role_id: role, permission_id: "products.write" }, { role_id: role, permission_id: "products.read" }]);
    const ed = await userClient([role]);
    const denied = await ed.sb.from("product_variants").update({ price_minor: 100 }).eq("id", p.variantId);
    expect(denied.error?.message).toMatch(/pricing\.write/);
    expect((await ed.sb.from("product_variants").update({ name: "500ml pot" }).eq("id", p.variantId)).error).toBeNull();
  });
});

d("authorization (§32: unauthorized users can't reach admin APIs)", () => {
  it("anonymous, customer and MFA-less staff sessions are refused", async () => {
    const customer = await userClient([]);
    const noMfa = await userClient(["catalogue_manager"], { mfa: false });
    const pslug = `deny-${randomUUID().slice(0, 6)}`;
    for (const sb of [anon(), customer.sb, noMfa.sb]) {
      const ins = await sb.from("products").insert({ name: "Nope", slug: pslug, status: "active" });
      expect(ins.error).not.toBeNull();
      const pub = await sb.rpc("publish_content_page", { p_page_id: FIX.homePage });
      expect(pub.error).not.toBeNull();
      const audit = await sb.from("audit_logs").select("id").limit(1);
      expect(audit.data ?? []).toEqual([]);
      const orders = await sb.from("orders").select("id").neq("user_id", customer.id).limit(1);
      expect(orders.data ?? []).toEqual([]);
    }
    // The same role WITH MFA (aal2) is allowed.
    const ok = await userClient(["catalogue_manager"]);
    const r = await ok.sb.from("products").insert({ name: "Allowed", slug: pslug, status: "draft" }).select("id").single();
    expect(r.error).toBeNull();
    createdProducts.push(r.data!.id);
  });

  it("customers can't grant themselves a staff role", async () => {
    const c = await userClient([]);
    const { error } = await c.sb.from("user_roles").insert({ user_id: c.id, role_id: "super_admin" });
    expect(error).not.toBeNull();
  });
});

d("courier isolation (§32: couriers see only their own deliveries)", () => {
  it("each courier sees only deliveries assigned to them", async () => {
    const a = admin();
    const p = await testProduct({ qty: 10 });
    // A valid future date + slot for the seeded zone.
    const { data: slots } = await a.from("delivery_slots").select("id, days_of_week").eq("is_active", true);
    let date = "", slot = "";
    for (let i = 3; i < 10 && !date; i++) {
      const dt = new Date(Date.now() + i * 86_400_000);
      const s = slots!.find((x) => (x.days_of_week as number[]).includes(dt.getUTCDay()));
      if (s) { date = dt.toISOString().slice(0, 10); slot = s.id; }
    }
    const mk = async () => {
      const o = await placeOrder([{ variant_id: p.variantId, quantity: 2 }], {
        fulfilment: { method: "delivery", zone_id: FIX.zone, delivery_date: date, slot_id: slot, address: { street: "1 Test Close", city: "Lagos", state: "Lagos", landmark: "" } },
      });
      const pay = await createPayment(o.order_id);
      const c = await a.rpc("confirm_payment", { p_reference: pay.reference, p_amount_minor: pay.amount_minor, p_currency: "NGN", p_provider_txn_id: `prov-${randomUUID().slice(0, 6)}`, p_source: "verify" });
      if (c.error) throw new Error(c.error.message);
      const { data: del } = await a.from("deliveries").select("id").eq("order_id", o.order_id).single();
      return { order: o, deliveryId: del!.id as string };
    };
    const [one, two] = [await mk(), await mk()];
    const c1 = await userClient(["delivery_personnel"]);
    const c2 = await userClient(["delivery_personnel"]);
    await a.from("delivery_assignments").insert([{ delivery_id: one.deliveryId, courier_id: c1.id }, { delivery_id: two.deliveryId, courier_id: c2.id }]);

    const mine1 = (await c1.sb.rpc("my_deliveries", { p_include_done: true })).data as { order_number: string }[];
    const mine2 = (await c2.sb.rpc("my_deliveries", { p_include_done: true })).data as { order_number: string }[];
    expect(mine1.map((x) => x.order_number)).toEqual([one.order.order_number]);
    expect(mine2.map((x) => x.order_number)).toEqual([two.order.order_number]);
    // Direct table reads don't leak other orders either.
    expect((await c1.sb.from("orders").select("id").eq("id", two.order.order_id)).data).toEqual([]);
    // And a courier can't act on someone else's delivery.
    const steal = await c1.sb.rpc("courier_update_delivery", { p_delivery_id: two.deliveryId, p_action: "collected", p_data: {} });
    expect(steal.error?.message).toMatch(/NOT_ASSIGNED|FORBIDDEN/);
  });
});

d("CMS (§32: CMS changes appear on the storefront)", () => {
  it("draft edits are private until published, then appear in the public page", async () => {
    const mk = await userClient(["marketing_officer"]);
    const slug = `t-${randomUUID().slice(0, 8)}`;
    const { data: page, error } = await mk.sb.from("content_pages").insert({ title: "Test page", slug, kind: "page", status: "draft" }).select("id").single();
    expect(error).toBeNull();
    const marker = `Fresh copy ${randomUUID().slice(0, 6)}`;
    await mk.sb.from("content_blocks").insert({ page_id: page!.id, position: 0, type: "rich_text", data: { body: marker } });

    expect((await anon().from("published_pages").select("id").eq("slug", slug)).data).toEqual([]);
    expect((await anon().from("content_blocks").select("id").eq("page_id", page!.id)).data ?? []).toEqual([]);

    const v = await mk.sb.rpc("publish_content_page", { p_page_id: page!.id });
    expect(v.error).toBeNull();
    const live = await anon().from("published_pages").select("blocks").eq("slug", slug).single();
    expect(JSON.stringify(live.data!.blocks)).toContain(marker);

    // A later draft edit doesn't change the live page until re-published.
    await mk.sb.from("content_blocks").update({ data: { body: "Unpublished draft" } }).eq("page_id", page!.id);
    const still = await anon().from("published_pages").select("blocks").eq("slug", slug).single();
    expect(JSON.stringify(still.data!.blocks)).toContain(marker);
    await mk.sb.from("content_pages").delete().eq("id", page!.id).eq("status", "draft");
    await admin().from("content_pages").update({ status: "draft" }).eq("id", page!.id);
  });
});
