import { test, expect } from "@playwright/test";
import { addToCart } from "./helpers";

const noOverflow = async (page: import("@playwright/test").Page) =>
  page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, view: window.innerWidth }));

test.describe("mobile (§32: no horizontal overflow)", () => {
  for (const path of ["/", "/shop", "/products/classic-vanilla-yoghurt", "/cart", "/checkout", "/track-order"]) {
    test(`${path} fits the viewport`, async ({ page }) => {
      if (path === "/cart" || path === "/checkout") await addToCart(page);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const { scroll, view } = await noOverflow(page);
      expect(scroll).toBeLessThanOrEqual(view + 1);
    });
  }

  test("checkout form is usable on a phone", async ({ page }) => {
    await addToCart(page);
    await page.goto("/checkout");
    await page.getByText("Pick up", { exact: true }).click();
    await page.getByRole("radio", { name: /bank transfer/i }).check();
    const { scroll, view } = await noOverflow(page);
    expect(scroll).toBeLessThanOrEqual(view + 1);
    await expect(page.getByRole("button", { name: /place order/i })).toBeVisible();
  });
});
