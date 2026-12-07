import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requirePermission, type Permission } from "@/lib/auth";

/** Staff data access: the user's own session, so RLS + in-function permission checks apply to every query. */
export async function staffDb(permission: Permission, next = "/admin") {
  const viewer = await requirePermission(permission, next);
  return { viewer, sb: await createClient() };
}

export type SP = Record<string, string | string[] | undefined>;
export const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
export const pageOf = (sp: SP) => Math.max(1, Number(one(sp.page) ?? 1) || 1);

export function lagosRange(days: number) {
  const to = new Date();
  const from = new Date(to.getTime() - days * 86_400_000);
  return { from: from.toISOString(), to: to.toISOString() };
}

/** Escape a value for PostgREST `ilike` / `or` filters. */
export const likeSafe = (s: string) => s.replace(/[%_,()*\\]/g, " ").trim().slice(0, 80);

/** Couriers (users holding the delivery role). Service-role read, only after the caller passed delivery.manage. */
export async function listCouriers() {
  await requirePermission("delivery.manage");
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const db = createAdminClient();
  const { data: roles } = await db.from("user_roles").select("user_id").eq("role_id", "delivery_personnel");
  const ids = (roles ?? []).map((r) => r.user_id);
  if (!ids.length) return [];
  const { data: profiles } = await db.from("profiles").select("id, full_name, email").in("id", ids);
  return (profiles ?? []).map((p) => ({ id: p.id as string, name: (p.full_name || p.email || p.id.slice(0, 8)) as string }));
}
