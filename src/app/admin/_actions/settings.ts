"use server";

import { z } from "zod";
import { updateTag } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { assertPermission, type Permission } from "@/lib/auth";
import { parseMajorToMinor } from "@/lib/money";
import { validatePalette, DEFAULT_BRAND_COLORS, type BrandColorKey } from "@/lib/brand";
import { TAGS } from "@/lib/catalogue";
import type { AdminState } from "./orders";

const s = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const n = (f: FormData, k: string) => s(f, k) || null;
const b = (f: FormData, k: string) => f.get(k) === "on";
const money = (f: FormData, k: string) => (s(f, k) ? parseMajorToMinor(s(f, k)) : null);
const httpsUrl = z.string().url().refine((u) => u.startsWith("https://"), "Must be an https:// link").nullable();

const KEY_PERMISSION: Record<string, Permission> = {
  brand: "content.write", announcement: "content.write", seo: "content.write", social: "content.write",
  contact: "settings.write", commerce: "settings.write", tax: "settings.write", notifications: "settings.write", security: "settings.write",
  bank_transfer: "payments.configure", araf: "araf.configure",
};

type Built = { value: Record<string, unknown> } | { error: string };

function build(key: string, f: FormData): Built {
  switch (key) {
    case "brand": {
      const colors: Partial<Record<BrandColorKey, string>> = {};
      for (const k of Object.keys(DEFAULT_BRAND_COLORS) as BrandColorKey[]) {
        const v = s(f, `color_${k}`);
        if (v) colors[k] = v.toUpperCase();
      }
      const problems = validatePalette(colors);
      if (problems.length) return { error: `Colours rejected for accessibility: ${problems.join(" ")}` };
      const logo = httpsUrl.safeParse(n(f, "logo_url"));
      if (!logo.success) return { error: "Logo URL must be an https:// link." };
      const name = s(f, "name");
      if (name.length < 2 || name.length > 60) return { error: "Brand name must be 2–60 characters." };
      return { value: { name, tagline: s(f, "tagline").slice(0, 120), logo_url: logo.data, colors: { ...DEFAULT_BRAND_COLORS, ...colors } } };
    }
    case "announcement":
      return { value: { enabled: b(f, "enabled"), messages: s(f, "messages").split("\n").map((m) => m.trim()).filter(Boolean).slice(0, 5).map((m) => m.slice(0, 140)) } };
    case "seo": {
      const img = httpsUrl.safeParse(n(f, "og_image"));
      if (!img.success) return { error: "Share image must be an https:// link." };
      return { value: { title: s(f, "title").slice(0, 70), description: s(f, "description").slice(0, 170), og_image: img.data } };
    }
    case "social": {
      const out: Record<string, string | null> = {};
      for (const k of ["instagram", "tiktok", "x", "facebook"]) {
        const r = httpsUrl.safeParse(n(f, k));
        if (!r.success) return { error: `${k} must be an https:// link.` };
        out[k] = r.data;
      }
      return { value: out };
    }
    case "contact": {
      const email = n(f, "email");
      if (email && !z.string().email().safeParse(email).success) return { error: "Invalid email." };
      return { value: { email, phone: n(f, "phone"), whatsapp: n(f, "whatsapp"), address: n(f, "address"), hours: n(f, "hours") } };
    }
    case "commerce": {
      const res = Number(s(f, "reservation_minutes"));
      const shelf = Number(s(f, "min_shelf_life_days"));
      if (!Number.isInteger(res) || res < 10 || res > 240) return { error: "Stock hold must be 10–240 minutes." };
      if (!Number.isInteger(shelf) || shelf < 0 || shelf > 30) return { error: "Minimum shelf life must be 0–30 days." };
      return { value: {
        reservation_minutes: res, min_shelf_life_days: shelf, guest_checkout: b(f, "guest_checkout"),
        subscriptions_enabled: b(f, "subscriptions_enabled"), corporate_enabled: b(f, "corporate_enabled"),
        reviews_enabled: b(f, "reviews_enabled"), wishlist_enabled: b(f, "wishlist_enabled"),
      } };
    }
    case "tax": {
      const pct = Number(s(f, "rate_percent"));
      if (!Number.isFinite(pct) || pct < 0 || pct > 50) return { error: "Tax rate must be between 0 and 50%." };
      return { value: { enabled: b(f, "enabled"), rate_bp: Math.round(pct * 100), label: s(f, "label") || "VAT", inclusive: b(f, "inclusive") } };
    }
    case "notifications": {
      const email = n(f, "admin_email");
      if (email && !z.string().email().safeParse(email).success) return { error: "Invalid email." };
      const low = Number(s(f, "low_stock_threshold"));
      const near = Number(s(f, "near_expiry_days"));
      if (!Number.isInteger(low) || low < 0 || !Number.isInteger(near) || near < 0 || near > 30) return { error: "Thresholds must be whole numbers." };
      return { value: { admin_email: email, low_stock_threshold: low, near_expiry_days: near } };
    }
    case "security":
      // MFA for staff is enforced from roles.requires_mfa; this flag can only ever be turned on here.
      return { value: { require_admin_mfa: true } };
    case "bank_transfer": {
      const acct = n(f, "account_number");
      if (acct && !/^\d{10}$/.test(acct)) return { error: "NUBAN account numbers have 10 digits." };
      const hours = Number(s(f, "expiry_hours"));
      if (!Number.isInteger(hours) || hours < 1 || hours > 168) return { error: "Expiry must be 1–168 hours." };
      return { value: { bank_name: n(f, "bank_name"), account_name: n(f, "account_name"), account_number: acct, instructions: s(f, "instructions").slice(0, 400), expiry_hours: hours } };
    }
    case "araf": {
      const min = money(f, "min_order");
      const max = money(f, "max_order");
      if (min !== null && max !== null && max < min) return { error: "Maximum must be above minimum." };
      const disclosure = s(f, "disclosure");
      if (disclosure.length < 40) return { error: "Keep a clear disclosure that ARAF decides eligibility and that approval is not payment." };
      const ids = (k: string) => s(f, k).split(/[\s,]+/).filter((x) => z.string().uuid().safeParse(x).success);
      return { value: { display: b(f, "display"), min_order_minor: min, max_order_minor: max, eligible_category_ids: ids("eligible_category_ids"), eligible_product_ids: ids("eligible_product_ids"), disclosure } };
    }
  }
  return { error: "Unknown setting." };
}

export async function saveSettingsAction(key: string, _: AdminState, f: FormData): Promise<AdminState> {
  const perm = KEY_PERMISSION[key];
  if (!perm) return { ok: false, message: "Unknown setting." };
  const viewer = await assertPermission(perm);
  const built = build(key, f);
  if ("error" in built) return { ok: false, message: built.error };
  const sb = await createClient();
  const { data: current } = await sb.from("site_settings").select("value").eq("key", key).maybeSingle();
  const value = { ...((current?.value ?? {}) as Record<string, unknown>), ...built.value };
  const { error, count } = await sb.from("site_settings").update({ value, updated_by: viewer.id, updated_at: new Date().toISOString() }, { count: "exact" }).eq("key", key);
  if (error || !count) return { ok: false, message: error && !/permission|42501/.test(error.message) ? "Couldn't save settings." : "You don't have permission to change this setting." };
  updateTag(TAGS.settings);
  return { ok: true, message: "Settings saved." };
}

/* ----------------------------------------------------------------------------------------------- payment providers */

export async function updateProviderAction(id: string, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("payments.configure");
  if (!["paystack", "flutterwave", "bank_transfer", "araf"].includes(id)) return { ok: false, message: "Unknown provider." };
  const enable = b(f, "is_enabled");
  if (enable) {
    const { providerReadiness } = await import("@/lib/payments/readiness");
    const sbr = await createClient();
    const { data: bank } = await sbr.from("site_settings").select("value").eq("key", "bank_transfer").single();
    const ready = providerReadiness((bank?.value ?? {}) as Record<string, string | null>).find((p) => p.id === id);
    if (ready && !ready.ready) return { ok: false, message: `Can't enable ${id}: ${ready.missing.join(", ")}.` };
  }
  const pos = Number(s(f, "position"));
  const row = {
    is_enabled: enable,
    display_name: s(f, "display_name").slice(0, 80) || undefined,
    description: n(f, "description"),
    position: Number.isInteger(pos) ? pos : 0,
    min_order_minor: money(f, "min_order"),
    max_order_minor: money(f, "max_order"),
    updated_at: new Date().toISOString(),
  };
  const sb = await createClient();
  const { error } = await sb.from("payment_providers").update(row).eq("id", id);
  if (error) return { ok: false, message: "Couldn't save provider." };
  updateTag(TAGS.payments);
  updateTag(TAGS.settings);
  return { ok: true, message: enable ? "Payment method enabled at checkout." : "Payment method saved (disabled)." };
}

/* ----------------------------------------------------------------------------------------------- notification templates */

export async function saveTemplateAction(id: string, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("settings.write");
  const body = s(f, "body");
  if (body.length < 5 || body.length > 5000) return { ok: false, message: "Template body must be 5–5000 characters." };
  const sb = await createClient();
  const { error } = await sb.from("notification_templates").update({ subject: n(f, "subject"), body, is_active: b(f, "is_active"), updated_at: new Date().toISOString() }).eq("id", id);
  return error ? { ok: false, message: "Couldn't save template." } : { ok: true, message: "Template saved." };
}
