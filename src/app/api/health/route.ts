import { connection } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

/** Liveness + database readiness. Reveals no configuration details. */
export async function GET() {
  await connection();
  const started = Date.now();
  let db = "ok";
  try {
    const { error } = await createAdminClient().from("roles").select("id", { head: true, count: "exact" });
    if (error) db = "error";
  } catch {
    db = "error";
  }
  return Response.json({ status: db === "ok" ? "ok" : "degraded", db, latency_ms: Date.now() - started }, { status: db === "ok" ? 200 : 503, headers: { "cache-control": "no-store" } });
}
