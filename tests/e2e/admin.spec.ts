import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { service, staffAccount, staffLogin } from "./helpers";

test.describe("admin → storefront (§32: published products and CMS changes appear on the storefront)", () => {
  test.describe.configure({ timeout: 150_000 });
  test.beforeEach(({ page }) => { page.on("dialog", (d) => d.accept()); });

  test("admin pages require sign-in", async ({ page }) => {
    await page.goto("/admin/products");
    await expect(page).toHaveURL(/\/login/);
    const api = await page.request.get("/api/admin/export?type=orders");
    expect([401, 403]).toContain(api.status());
  });

  test("a catalogue manager creates and publishes a product; it appears in the shop", async ({ page }) => {
    const acct = await staffAccount(["catalogue_manager"]);
    await staffLogin(page, acct);
    const name = `E2E Yoghurt ${randomUUID().slice(0, 6)}`;
    const { data: cat } = await service().from("categories").select("id").eq("is_active", true).limit(1).single();
    await page.goto("/admin/products/new");
    await page.fill("#name", name);
    await page.selectOption("#category_id", cat!.id);
    await page.fill("#variant_name", "500ml");
    await page.fill("#sku", `E2E-${randomUUID().slice(0, 8)}`);
    await page.fill("#price", "2800");
    await page.getByRole("button", { name: "Create draft" }).click();
    await page.waitForURL(/\/admin\/products\/[0-9a-f-]{36}(\?|$)/);
    const id = new URL(page.url()).pathname.split("/").pop()!;
    const { data: p } = await service().from("products").select("slug, status").eq("id", id).single();
    expect(p!.status).toBe("draft");

    // Not visible before publishing (unlisted slugs stream in, so check the content, not the status code).
    const shopper = await page.context().browser()!.newPage();
    await shopper.goto(`/products/${p!.slug}`);
    await expect(shopper.locator("body")).toContainText(/went missing|doesn.t exist/i);
    await expect(shopper.locator("body")).not.toContainText(name);

    await page.getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText(/now visible on the storefront/i)).toBeVisible();
    await shopper.goto(`/products/${p!.slug}`);
    await expect(shopper.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(shopper.locator("main")).toContainText("₦2,800");
    await shopper.close();
    await service().from("products").update({ status: "archived" }).eq("id", id);
  });

  test("a marketing officer publishes a CMS page; it appears on the site", async ({ page }) => {
    const acct = await staffAccount(["marketing_officer"]);
    await staffLogin(page, acct);
    const slug = `e2e-${randomUUID().slice(0, 8)}`;
    await page.goto("/admin/website");
    await page.fill("#title", "E2E page");
    await page.fill("#slug", slug);
    await page.getByRole("button", { name: /create/i }).click();
    await page.waitForURL(/\/admin\/website\/pages\//);
    const marker = `Fresh from the dairy ${randomUUID().slice(0, 6)}`;
    const editor = page.locator("textarea[name=data]").first();
    await editor.fill(JSON.stringify({ body: marker }));
    await editor.locator("xpath=ancestor::form").getByRole("button", { name: /save/i }).click();
    await expect(page.getByText(/block saved/i)).toBeVisible();
    const visitor = await page.context().browser()!.newPage();
    await visitor.goto(`/${slug}`);
    await expect(visitor.locator("body")).toContainText(/went missing|doesn.t exist/i);
    await page.getByRole("button", { name: /^publish/i }).click();
    await expect(page.getByText(/published version/i)).toBeVisible();
    // Record what the very first request after publishing returns, then require the page to be live.
    await visitor.goto(`/${slug}`);
    const firstView = (await visitor.locator("#main").first().innerText()).includes(marker);
    test.info().annotations.push({ type: "first-request-after-publish", description: firstView ? "fresh" : "stale 404" });
    console.log(`[cms] first request after publish: ${firstView ? "fresh" : "stale 404"}`);
    if (!firstView) await visitor.goto(`/${slug}`);
    await expect(visitor.locator("#main").first()).toContainText(marker);
    await visitor.close();
  });
});
