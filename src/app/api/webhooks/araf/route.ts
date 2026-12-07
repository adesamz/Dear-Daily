import { handleArafWebhook } from "@/lib/payments/araf/service";
import { arafAvailable } from "@/lib/payments/araf";
import { logger } from "@/lib/logger";

/**
 * ARAF webhook endpoint. While live ARAF is not implemented this only accepts SIMULATOR events
 * (signed with ARAF_WEBHOOK_SECRET) in non-production environments; otherwise it returns 503.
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
