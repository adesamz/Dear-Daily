import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { logger } from "@/lib/logger";
import { dispatchNotifications } from "@/lib/notifications/dispatch";
import { verifyAndApply } from "@/lib/payments/service";

/**
 * Durable maintenance cycle. Invoked by Vercel Cron (or a Render worker) via POST /api/jobs/run.
 * Each task is idempotent and safe to run concurrently; database functions use SKIP LOCKED.
 */
export async function runMaintenance() {
  const db = createAdminClient();
  const results: Record<string, unknown> = {};

  const step = async (name: string, fn: () => Promise<unknown>) => {
    try {
      results[name] = await fn();
    } catch (e) {
      results[name] = { error: (e as Error).message };
      logger.error("jobs.step_failed", { step: name, error: (e as Error).message });
      await db.rpc("enqueue_job", { p_type: "alert.job_failed", p_payload: { step: name, error: (e as Error).message.slice(0, 300) }, p_dedupe: `job-failed:${name}:${new Date().toISOString().slice(0, 13)}` });
    }
  };

  // 1) Reconcile gateway payments that are still unresolved (delayed or missed webhooks).
  await step("reconcile_payments", async () => {
    const since = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
    const before = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const { data } = await db
      .from("payments")
      .select("reference")
      .in("provider", ["paystack", "flutterwave"])
      .in("status", ["initiated", "pending"])
      .gte("created_at", since)
      .lte("created_at", before)
      .limit(50);
    const out: Record<string, string> = {};
    for (const p of data ?? []) out[p.reference] = await verifyAndApply(p.reference, "reconcile");
    return out;
  });
  // 2) Release stock held by orders whose payment window expired.
  await step("expire_unpaid_orders", async () => (await db.rpc("expire_unpaid_orders")).data);
  // 3) Move expired batch stock out of sellable inventory.
  await step("expire_batches", async () => (await db.rpc("expire_batches")).data);
  // 4) Apply scheduled price changes.
  await step("apply_scheduled_prices", async () => (await db.rpc("apply_scheduled_prices")).data);
  // 5) Daily inventory alerts (deduplicated per day).
  await step("inventory_alerts", async () => {
    const day = new Date().toISOString().slice(0, 10);
    const { data: near } = await db.rpc("enqueue_job", { p_type: "alert.inventory", p_payload: {}, p_dedupe: `inventory-alert:${day}` });
    if (!near) return "already queued";
    const { data: settings } = await db.from("site_settings").select("value").eq("key", "notifications").single();
    const days = Number(settings?.value?.near_expiry_days ?? 3);
    const limit = new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
    const { count } = await db.from("inventory_batches").select("id", { count: "exact", head: true }).gt("qty_available", 0).lte("expires_on", limit);
    if (count) await db.rpc("queue_admin_alert", { p_template: "admin_near_expiry", p_payload: { count, days } });
    return { near_expiry_batches: count ?? 0 };
  });
  // 6) Queued jobs (alerts etc.).
  await step("jobs", async () => {
    const { data: jobs } = await db.rpc("claim_jobs", { p_worker: `web-${process.pid}`, p_limit: 20 });
    for (const j of (jobs ?? []) as { id: string; job_type: string; payload: Record<string, unknown>; attempts: number; max_attempts: number }[]) {
      try {
        if (j.job_type === "alert.job_failed") {
          await db.rpc("queue_admin_alert", { p_template: "admin_job_failed", p_payload: { job_type: j.payload.step, error: j.payload.error } });
        }
        await db.rpc("finish_job", { p_id: j.id, p_ok: true });
      } catch (e) {
        await db.rpc("finish_job", { p_id: j.id, p_ok: false, p_error: (e as Error).message });
      }
    }
    return jobs?.length ?? 0;
  });
  // 7) Send notifications.
  await step("notifications", () => dispatchNotifications(100));
  return results;
}
