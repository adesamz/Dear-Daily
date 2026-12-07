import "server-only";
import { connection } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

/** Live sellable stock per variant (never cached: stock changes with every order). */
export async function getAvailability(variantIds: string[]): Promise<Record<string, number>> {
  await connection();
  if (!variantIds.length) return {};
  const { data, error } = await createAdminClient().rpc("variant_availability", { p_variant_ids: variantIds });
  if (error) throw error;
  const out: Record<string, number> = {};
  for (const r of (data ?? []) as { variant_id: string; available: number }[]) out[r.variant_id] = r.available;
  return out;
}
