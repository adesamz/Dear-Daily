import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { redact } from "@/lib/redact";
import { logger } from "@/lib/logger";
import { arafClient } from "./index";
import { ArafIgnoredEvent } from "./sandbox-client";

/**
 * Apply a verified ARAF webhook. Approval/offer events only move the financing state; the order is
 * confirmed solely by a `settled` event carrying a settlement reference and an amount that matches the
 * order total (enforced in araf_apply_status → confirm_payment).
 */
export async function handleArafWebhook(rawBody: string, headers: Headers) {
  const db = createAdminClient();
  let event;
  try {
    event = await arafClient().verifyWebhook(rawBody, headers);
  } catch (e) {
    if (e instanceof ArafIgnoredEvent) return { status: 200 as const };
    logger.warn("araf.webhook_rejected", { error: (e as Error).message });
    return { status: 401 as const };
  }
  const { data: session } = await db
    .from("araf_checkout_sessions")
    .select("id, status, payment_id, payments(reference)")
    .eq("external_session_id", event.externalSessionId)
    .maybeSingle();
  const reference = (session?.payments as unknown as { reference: string } | null)?.reference ?? null;

  const { error: dupErr } = await db.from("payment_events").insert({
    provider: "araf",
    event_id: event.eventId,
    event_type: event.status,
    reference,
    signature_valid: true,
    payload_redacted: redact(event),
  });
  if (dupErr) {
    if (dupErr.code === "23505") return { status: 200 as const, duplicate: true };
    throw dupErr;
  }
  if (!session) {
    await db.from("payment_events").update({ process_status: "ignored", error: "unknown session" }).eq("provider", "araf").eq("event_id", event.eventId);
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
    },
  });
  await db
    .from("payment_events")
    .update({ process_status: error ? "failed" : "processed", error: error?.message ?? null, processed_at: new Date().toISOString() })
    .eq("provider", "araf")
    .eq("event_id", event.eventId);
  if (error) {
    // Invalid transitions are permanent errors: acknowledge so the sender does not retry forever.
    const permanent = /ARAF_INVALID_TRANSITION|ARAF_SETTLEMENT_DETAILS_REQUIRED/.test(error.message);
    logger.error("araf.apply_failed", { error: error.message });
    return { status: permanent ? (200 as const) : (500 as const) };
  }
  return { status: 200 as const };
}
