import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { ArafDemoProfile } from "./types";

type ProfileRow = {
  id: string;
  email: string | null;
  phone: string | null;
  full_name: string | null;
  created_at: string | null;
};

/**
 * Pay with ARAF management demo profile lookup.
 *
 * Identity comes only from the validated Dear & Daily Supabase session. The page accepts no customer id, UUID or
 * email parameter, and every query is scoped to the authenticated user id. Only the allowlisted fields below are
 * returned; BVN, OTPs, password hashes, payment credentials and secrets are never selected or exposed.
 */
export async function getArafDemoProfile(): Promise<ArafDemoProfile | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  const user = data?.user;
  if (error || !user?.id) return null;

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return null; // fail closed if server-only configuration is unavailable
  }

  const [customerResult, profileResult, orderResult] = await Promise.all([
    admin
      .from("customers")
      .select("id,user_id,email,phone,full_name,created_at")
      .eq("user_id", user.id)
      .maybeSingle(),
    admin
      .from("profiles")
      .select("id,email,phone,full_name,created_at")
      .eq("id", user.id)
      .maybeSingle(),
    // The approved demo customer has no phone on its profile; its own orders carry a real contact phone.
    admin
      .from("orders")
      .select("phone")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (customerResult.error || profileResult.error || orderResult.error) return null;

  const row = (customerResult.data ?? profileResult.data) as ProfileRow | null;
  if (!row) return null;

  const orderPhone = (orderResult.data as { phone: string | null } | null)?.phone ?? null;

  return {
    id: row.id,
    name: row.full_name?.trim() || user.email?.split("@")[0] || "Customer",
    email: row.email ?? user.email ?? "",
    phone: row.phone ?? orderPhone,
    created_at: row.created_at ?? null,
    source: "dear-daily",
  };
}
