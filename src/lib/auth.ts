import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Permission =
  | "dashboard.view" | "products.read" | "products.write" | "products.publish" | "pricing.write" | "categories.write"
  | "media.write" | "inventory.read" | "inventory.write" | "orders.read" | "orders.write" | "orders.cancel"
  | "customers.read" | "payments.read" | "payments.verify" | "payments.configure" | "refunds.request" | "refunds.approve"
  | "araf.read" | "araf.configure" | "delivery.manage" | "delivery.perform" | "subscriptions.manage" | "marketing.manage"
  | "content.write" | "reports.view" | "reports.export" | "users.manage" | "settings.write" | "integrations.manage"
  | "audit.read" | "support.manage" | "corporate.manage";

export type Viewer = {
  id: string;
  email: string | null;
  aal: "aal1" | "aal2";
  roles: string[];
  permissions: Set<Permission>;
  isStaff: boolean;
  /** Staff whose roles require MFA but whose session is not yet aal2. */
  needsMfa: boolean;
};

/** Current signed-in user with roles/permissions, resolved once per request. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (!claims?.sub) return null;
  const [{ data: roles }, { data: perms }, { data: mfaEnforced }] = await Promise.all([
    supabase.from("user_roles").select("role_id, roles(is_staff, requires_mfa)").eq("user_id", claims.sub),
    supabase.rpc("my_permissions"),
    supabase.rpc("mfa_required"),
  ]);
  const roleRows = (roles ?? []) as unknown as { role_id: string; roles: { is_staff: boolean; requires_mfa: boolean } | null }[];
  const aal = (claims.aal as "aal1" | "aal2") ?? "aal1";
  const isStaff = roleRows.some((r) => r.roles?.is_staff);
  const requiresMfa = roleRows.some((r) => r.roles?.requires_mfa);
  const permissions = new Set(((perms ?? []) as string[]) as Permission[]);
  return {
    id: claims.sub,
    email: (claims.email as string) ?? null,
    aal,
    roles: roleRows.map((r) => r.role_id),
    permissions,
    isStaff,
    // The database only grants permissions to MFA-requiring roles on aal2 sessions (when MFA is enforced).
    needsMfa: isStaff && requiresMfa && aal !== "aal2" && mfaEnforced === true,
  };
});

export async function requireUser(next = "/account") {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(next)}`);
  return viewer;
}

/** For admin pages/actions: requires a staff session holding the permission (DB-enforced again by RLS). */
export async function requirePermission(permission: Permission, next = "/admin") {
  const viewer = await requireUser(next);
  if (viewer.needsMfa) redirect(`/mfa?next=${encodeURIComponent(next)}`);
  if (!viewer.permissions.has(permission)) redirect("/admin/forbidden");
  return viewer;
}

/** Throwing variant for server actions / route handlers. */
export async function assertPermission(permission: Permission) {
  const viewer = await getViewer();
  // needsMfa: defence in depth — the database already withholds staff permissions from aal1 sessions.
  if (!viewer || viewer.needsMfa || !viewer.permissions.has(permission)) {
    throw new AuthorizationError(permission);
  }
  return viewer;
}

export class AuthorizationError extends Error {
  constructor(public permission: string) {
    super(`Not authorised (${permission})`);
    this.name = "AuthorizationError";
  }
}
