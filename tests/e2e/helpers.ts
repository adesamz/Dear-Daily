import { expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { totp } from "../support/totp";

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
export const service = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, opts);

/** Adds the first in-stock variant of a seeded product to the cart through the real UI. */
export async function addToCart(page: Page, slug = "classic-vanilla-yoghurt", size = "500ml") {
  await page.goto(`/products/${slug}`);
  await page.getByRole("radiogroup", { name: "Size", exact: true }).getByRole("radio", { name: new RegExp(size, "i") }).click();
  await page.getByRole("button", { name: /^add to cart$/i }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
}

/**
 * A throwaway local staff account with a real TOTP factor. Random password, created through the
 * Supabase admin API against the LOCAL stack only — never a shared or production credential.
 */
export async function staffAccount(roles: string[]) {
  if (!/localhost|127\.0\.0\.1/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")) throw new Error("e2e staff accounts are local-only");
  const a = service();
  const email = `e2e-${randomUUID().slice(0, 8)}@example.test`;
  const password = `E2e-${randomUUID()}-x9!`;
  const { data, error } = await a.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: "E2E Staff" } });
  if (error) throw error;
  for (const r of roles) await a.from("user_roles").insert({ user_id: data.user.id, role_id: r });
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, opts);
  await sb.auth.signInWithPassword({ email, password });
  const en = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "e2e" });
  if (en.error) throw en.error;
  const secret = en.data.totp.secret;
  const v = await sb.auth.mfa.challengeAndVerify({ factorId: en.data.id, code: totp(secret) });
  if (v.error) throw v.error;
  return { email, password, secret };
}

export async function staffLogin(page: Page, acct: { email: string; password: string; secret: string }) {
  await page.goto("/login?next=/admin");
  await page.fill("#email", acct.email);
  await page.fill("#password", acct.password);
  await page.click("button[type=submit]");
  await page.waitForURL(/\/mfa/);
  await page.fill("#code", totp(acct.secret));
  await page.click("button[type=submit]");
  try {
    await page.waitForURL((u) => u.pathname === "/admin", { timeout: 8000 });
    return;
  } catch {
    // The enrolment code may not be reusable within the same 30s window: use the next one.
    await page.waitForTimeout(30_000 - (Date.now() % 30_000) + 500);
  }
  await page.fill("#code", totp(acct.secret));
  await page.click("button[type=submit]");
  await page.waitForURL((u) => u.pathname === "/admin");
}
