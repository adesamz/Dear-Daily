"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { assertPermission } from "@/lib/auth";
import { parseMajorToMinor } from "@/lib/money";
import type { AdminState } from "./orders";

const s = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const money = (f: FormData, k: string) => (s(f, k) ? parseMajorToMinor(s(f, k)) : null);
const posInt = (f: FormData, k: string) => {
  const v = s(f, k);
  if (!v) return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : NaN;
};
/** <input type="datetime-local"> value interpreted as Lagos time (UTC+1, no DST). */
const lagos = (v: string) => (v ? new Date(`${v}:00+01:00`) : null);

export async function saveCouponAction(id: string | null, _: AdminState, f: FormData): Promise<AdminState> {
  const viewer = await assertPermission("marketing.manage");
  const code = s(f, "code").toUpperCase();
  const type = s(f, "discount_type");
  if (!/^[A-Z0-9_-]{3,32}$/.test(code)) return { ok: false, message: "Code: 3–32 letters, numbers, - or _." };
  if (!["percentage", "fixed", "free_delivery"].includes(type)) return { ok: false, message: "Choose a discount type." };
  let value = 0;
  if (type === "percentage") {
    const pct = Number(s(f, "value"));
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) return { ok: false, message: "Percentage must be between 0 and 100." };
    value = Math.round(pct * 100);
  } else if (type === "fixed") {
    const m = money(f, "value");
    if (!m || m <= 0) return { ok: false, message: "Enter the discount amount in naira." };
    value = m;
  }
  const starts = lagos(s(f, "starts_at"));
  const ends = lagos(s(f, "ends_at"));
  if ((starts && Number.isNaN(starts.getTime())) || (ends && Number.isNaN(ends.getTime()))) return { ok: false, message: "Invalid dates." };
  if (starts && ends && ends <= starts) return { ok: false, message: "End must be after start." };
  const usage = posInt(f, "usage_limit");
  const perCustomer = posInt(f, "per_customer_limit");
  if (Number.isNaN(usage) || Number.isNaN(perCustomer)) return { ok: false, message: "Limits must be positive whole numbers (or blank)." };
  const row = {
    code, discount_type: type, value,
    description: s(f, "description") || null,
    min_subtotal_minor: money(f, "min_subtotal") ?? 0,
    max_discount_minor: money(f, "max_discount"),
    starts_at: starts?.toISOString() ?? null,
    ends_at: ends?.toISOString() ?? null,
    usage_limit: usage, per_customer_limit: perCustomer,
    first_order_only: f.get("first_order_only") === "on",
    applies_to_sale_items: f.get("applies_to_sale_items") === "on",
    is_active: f.get("is_active") === "on",
  };
  const sb = await createClient();
  const { error } = id ? await sb.from("coupons").update(row).eq("id", id) : await sb.from("coupons").insert({ ...row, created_by: viewer.id });
  if (error) return { ok: false, message: error.code === "23505" ? "That code already exists." : /permission|42501/.test(error.message) ? "You don't have permission." : "Couldn't save coupon." };
  return { ok: true, message: id ? "Coupon saved." : `Coupon ${code} created.` };
}

/* ----------------------------------------------------------------------------------------------- staff roles */

export async function grantRoleAction(_: AdminState, f: FormData): Promise<AdminState> {
  const viewer = await assertPermission("users.manage");
  const email = s(f, "email").toLowerCase();
  const role = s(f, "role_id");
  if (!z.string().email().safeParse(email).success) return { ok: false, message: "Enter the person's account email." };
  const sb = await createClient();
  const { data: roleRow } = await sb.from("roles").select("id, is_staff").eq("id", role).maybeSingle();
  if (!roleRow?.is_staff) return { ok: false, message: "Choose a staff role." };
  // The person must already have registered — we never create accounts or passwords on their behalf.
  const { data: profile } = await sb.from("profiles").select("id").eq("email", email).maybeSingle();
  if (!profile) return { ok: false, message: "No account uses that email. Ask them to register at /register first, then grant the role." };
  const { error } = await sb.from("user_roles").insert({ user_id: profile.id, role_id: role, granted_by: viewer.id });
  if (error) {
    if (error.code === "23505") return { ok: false, message: "They already have that role." };
    if (/row-level security|42501|permission/i.test(error.message)) return { ok: false, message: role === "super_admin" ? "Only a super admin can grant super admin." : "You don't have permission." };
    return { ok: false, message: "Couldn't grant the role." };
  }
  return { ok: true, message: `Role granted. ${role === "delivery_personnel" ? "They can now sign in to the delivery portal." : "They must set up two-factor authentication at their next sign-in."}` };
}

export async function revokeRoleAction(userId: string, roleId: string): Promise<AdminState> {
  const viewer = await assertPermission("users.manage");
  if (userId === viewer.id) return { ok: false, message: "You can't remove your own roles." };
  const sb = await createClient();
  if (roleId === "super_admin") {
    const { count } = await sb.from("user_roles").select("user_id", { count: "exact", head: true }).eq("role_id", "super_admin");
    if ((count ?? 0) <= 1) return { ok: false, message: "There must always be at least one super admin." };
  }
  const { error, count } = await sb.from("user_roles").delete({ count: "exact" }).eq("user_id", userId).eq("role_id", roleId);
  if (error || !count) return { ok: false, message: roleId === "super_admin" ? "Only a super admin can remove super admin." : "Couldn't remove the role." };
  return { ok: true, message: "Role removed. Takes effect on their next request." };
}
