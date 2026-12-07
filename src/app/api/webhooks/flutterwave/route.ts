import { handleProviderWebhook } from "@/lib/payments/service";
import { logger } from "@/lib/logger";

/** flutterwave webhook: signature verified on the raw body, deduplicated by event id, then re-verified via the provider API. */
export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > 256 * 1024) return new Response("payload too large", { status: 413 });
  try {
    const res = await handleProviderWebhook("flutterwave", raw, request.headers);
    return new Response(res.status === 200 ? "ok" : "rejected", { status: res.status });
  } catch (e) {
    logger.error("webhook.flutterwave.error", { error: (e as Error).message });
    return new Response("error", { status: 500 });
  }
}
