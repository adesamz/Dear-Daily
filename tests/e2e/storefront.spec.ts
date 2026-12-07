import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { addToCart } from "./helpers";

test.describe("storefront (§32: browse, variants, cart, totals, checkout)", () => {
  test("home shows the hero and products from the catalogue", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/joy/i);
    await page.goto("/shop");
    await expect(page.getByRole("link", { name: /classic vanilla/i }).first()).toBeVisible();
  });

  test("selecting a size changes the price shown", async ({ page }) => {
    await page.goto("/products/classic-vanilla-yoghurt");
    const panel = page.locator("main");
    await page.getByRole("radiogroup", { name: "Size", exact: true }).getByRole("radio", { name: /250ml/i }).click();
    await expect(panel).toContainText("₦1,500");
    await page.getByRole("radiogroup", { name: "Size", exact: true }).getByRole("radio", { name: /1 litre/i }).click();
    await expect(page.getByRole("radiogroup", { name: "Size", exact: true }).getByRole("radio", { name: /1 litre/i })).toHaveAttribute("aria-checked", "true");
    await expect(panel).toContainText("₦5,000");
  });

  test("adding to cart and the cart totals come from the server", async ({ page }) => {
    await addToCart(page, "classic-vanilla-yoghurt", "500ml");
    await page.goto("/cart");
    await expect(page.locator("main")).toContainText("Classic Vanilla");
    await expect(page.locator("main")).toContainText("₦2,800");
  });

  test("an invalid promo code is rejected", async ({ page }) => {
    await addToCart(page);
    await page.goto("/cart");
    const code = page.locator("#promo");
    await code.fill("NOT-A-REAL-CODE");
    await page.getByRole("button", { name: /apply/i }).click();
    // Shown as a toast; no discount line appears.
    await expect(page.getByText(/isn.t valid|not valid|invalid|not found|expired/i).first()).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/Discount/);
  });

  test("checkout by bank transfer places an unpaid order (receipt never marks it paid)", async ({ page }) => {
    await addToCart(page, "classic-vanilla-yoghurt", "500ml");
    await page.goto("/checkout");
    await page.fill("#full_name", "E2E Shopper");
    await page.fill("#email", `e2e-${Date.now()}@example.test`);
    await page.fill("#phone", "08031234567");
    await page.getByText("Pick up", { exact: true }).click();
    await page.getByRole("radio", { name: /bank transfer/i }).check();
    await expect(page.getByRole("complementary", { name: "Order summary" })).toContainText("₦2,800");
    await page.getByRole("checkbox", { name: /i agree to the terms/i }).check();
    await page.getByRole("button", { name: /place order/i }).click();
    await page.waitForURL(/\/checkout\/(payment|confirmation)/, { timeout: 30_000 });
    await expect(page.locator("main")).toContainText(/transfer|account number/i);
    await expect(page.locator("main")).not.toContainText(/payment (received|confirmed)/i);
  });

  for (const path of ["/", "/shop", "/products/classic-vanilla-yoghurt", "/cart", "/checkout", "/login"]) {
    test(`no serious accessibility violations on ${path}`, async ({ page }) => {
      if (path === "/checkout" || path === "/cart") await addToCart(page);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      const serious = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(serious.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    });
  }
});
