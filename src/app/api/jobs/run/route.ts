import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { runMaintenance } from "@/lib/jobs/runner";
import { logger } from "@/lib/logger";

function authorised(request: Request) {
  const secret = env().CRON_SECRET;
  const header = request.headers.get("authorization") ?? "";
  if (!secret) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Scheduled maintenance (Vercel Cron or the Render worker): reconciliation, expiries, alerts, notifications. */
async function handle(request: Request) {
  if (!authorised(request)) return new Response("unauthorised", { status: 401 });
  try {
    const summary = await runMaintenance();
    return Response.json({ ok: true, summary });
  } catch (e) {
    logger.error("jobs.run_failed", { error: (e as Error).message });
    return Response.json({ ok: false }, { status: 500 });
  }
}

export const GET = handle; // Vercel Cron issues GET with the CRON_SECRET bearer
export const POST = handle;
export const maxDuration = 60;
