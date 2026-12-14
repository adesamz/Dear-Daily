import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { redact } from "@/lib/redact";
import { logger } from "@/lib/logger";
import { arafClient } from "./index";

/**
 * Apply a verified Pay with ARAF webhook.
 * Financing approval and vendor payment are distinct events; only vendor.payment_confirmed
 * maps to the settlement transition. Goods release remains a separate Bank authorisation.
 */
export async function handleArafWebhook(rawBody: string, headers: Headers) {
  const db = createAdminClient();
  let event;
  try {
    event = await arafClient().verifyWebhook(rawBody, headers);
  } catch (e) {
    logger.warn("araf.webhook_rejected", { error: (e as Error).message });
    return { status: 401 as const };
  }

  let sessionQuery = db
    .from("araf_checkout_sessions")
    .select("id, status, payment_id, payments(reference), orders!inner(order_number)");

  let matches: unknown[] | null = null;
  let lookupError: { message: string } | null = null;
  if (event.externalSessionId) {
    const result = await db.from("araf_checkout_sessions")
      .select("id, status, payment_id, payments(reference), orders!inner(order_number)")
      .eq("external_session_id", event.externalSessionId);
    matches = result.data;
    lookupError = result.error;
  } else if (event.merchantOrderReference) {
    const result = await db.from("araf_checkout_sessions")
      .select("id, status, payment_id, payments(reference), orders!inner(order_number)")
      .eq("orders.order_number", event.merchantOrderReference)
      .order("created_at", { ascending: false })
      .limit(1);
    matches = result.data;
    lookupError = result.error;
  } else {
    return { status: 200 as const };
  }
  if (lookupError) throw lookupError;
  const session = Array.isArray(matches) ? matches[0] : matches;
  const reference = (session?.payments as unknown as { reference: string } | null)?.reference ?? null;

  const { error: dupErr } = await db.from("payment_events").insert({
    provider: "araf",
    event_id: event.eventId,
    event_type: event.eventType ?? event.status ?? "unknown",
    reference,
    signature_valid: true,
    payload_redacted: redact(event),
  });
  if (dupErr) {
    if (dupErr.code === "23505") return { status: 200 as const, duplicate: true };
    throw dupErr;
  }

  if (!session) {
    await db.from("payment_events").update({ process_status: "ignored", error: "unknown checkout session" })
      .eq("provider", "araf").eq("event_id", event.eventId);
    return { status: 200 as const };
  }

  // Informational events (e.g. goods.release_authorized) are recorded but never treated as payment.
  if (!event.status) {
    await db.from("payment_events").update({ process_status: "processed", processed_at: new Date().toISOString() })
      .eq("provider", "araf").eq("event_id", event.eventId);
    return { status: 200 as const };
  }

  const { error } = await db.rpc("araf_apply_status", {
    p_session_id: session.id,
    p_to: event.status,
    p_source: "webhook",
    p_data: {
      settlement_reference: event.settlement?.reference,
      settlement_amount_minor: event.settlement?.amountMinor,
      currency: event.settlement?.currency,
      offer_summary: event.offerSummary ? redact(event.offerSummary) : undefined,
      release_reference: event.releaseReference,
      event_type: event.eventType,
      resource_version: event.resourceVersion,
    },
  });

  await db.from("payment_events")
    .update({ process_status: error ? "failed" : "processed", error: error?.message ?? null, processed_at: new Date().toISOString() })
    .eq("provider", "araf").eq("event_id", event.eventId);

  if (error) {
    const permanent = /ARAF_INVALID_TRANSITION|ARAF_SETTLEMENT_DETAILS_REQUIRED/.test(error.message);
    logger.error("araf.apply_failed", { error: error.message, eventType: event.eventType ?? event.status });
    return { status: permanent ? (200 as const) : (500 as const) };
  }
  return { status: 200 as const };
}
