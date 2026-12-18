import { handleArafWebhook } from "@/lib/payments/araf/service";
import { arafAvailable } from "@/lib/payments/araf";
import { logger } from "@/lib/logger";

/**
 * Pay with ARAF webhook endpoint. The sandbox client accepts only signed sandbox events.
 * Release-authorisation events are additionally checked against the partner API before settlement.
 * The production/live client remains disabled until separately approved and implemented.
 */
export async function POST(request: Request) {
  if (!arafAvailable()) return new Response("ARAF integration not enabled", { status: 503 });
  const raw = await request.text();
  if (raw.length > 64 * 1024) return new Response("payload too large", { status: 413 });
  try {
    const res = await handleArafWebhook(raw, request.headers);
    return new Response(res.status === 200 ? "ok" : "rejected", { status: res.status });
  } catch (e) {
    logger.error("webhook.araf.error", { error: (e as Error).message });
    return new Response("error", { status: 500 });
  }
}
