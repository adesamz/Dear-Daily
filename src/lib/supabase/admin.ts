import "server-only";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

let client: SupabaseClient | undefined;

/**
 * Service-role client. Bypasses RLS — use ONLY in trusted server modules (checkout, payment verification,
 * webhooks, jobs, cart). Never import from client components; `server-only` enforces this at build time.
 */
export function createAdminClient(): SupabaseClient {
  if (!client) {
    const e = env();
    client = createSupabaseClient(e.NEXT_PUBLIC_SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}
