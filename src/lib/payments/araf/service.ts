import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { redact } from "@/lib/redact";
import { logger } from "@/lib/logger";
import { arafClient } from "./index";
import type { ArafWebhookEvent } from "./types";
import { webhookBindingMismatch } from "./binding";

/**
 * Apply a verified ARAF webhook. Approval/offer events only move the financing state; the order is
 * confirmed solely by a `settled` event carrying a settlement reference and an amount that matches the
 * order total (enforced in araf_apply_status → confirm_payment).
 */
export async function handleArafWebhook(rawBody: string, headers: Headers) {
  const db = createAdminClient();
  let event;
  const client = arafClient();
  try {
    event = await client.verifyWebhook(rawBody, headers);
  } catch (e) {
    logger.warn("araf.webhook_rejected", { error: (e as Error).message });
    return { status: 401 as const };
  }
  if (client.environment === "sandbox") return handleSandboxEvent(db, event);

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

/**
 * Sandbox partner events update checkout, financing, vendor-payment and release status only. None of
 * them confirms the Dear & Daily order: payment confirmation needs a verified settlement, which the
 * sandbox webhooks do not provide, and a redirect or checkout event is never proof of payment.
 */
async function handleSandboxEvent(db: ReturnType<typeof createAdminClient>, event: ArafWebhookEvent) {
  const { data: session } = await db
    .from("araf_checkout_sessions")
    .select("id, partner_id, environment, payments(reference), orders(order_number)")
    .eq("application_reference", event.applicationReference ?? "")
    .maybeSingle();
  const reference = (session?.payments as unknown as { reference: string } | null)?.reference ?? null;

  const { error: dupErr } = await db.from("payment_events").insert({
    provider: "araf",
    event_id: event.eventId,
    event_type: event.eventType ?? "unknown",
    reference,
    signature_valid: true,
    payload_redacted: redact(event),
  });
  if (dupErr) {
    if (dupErr.code !== "23505") throw dupErr;
    // Only finished events are duplicates. A stored-but-failed event must be processed again on retry.
    const { data: prior } = await db.from("payment_events").select("process_status").eq("provider", "araf").eq("event_id", event.eventId).maybeSingle();
    if (prior?.process_status === "processed" || prior?.process_status === "ignored") return { status: 200 as const, duplicate: true };
  }
  if (!session) {
    // The webhook can arrive before araf_checkout_started commits the application reference. Fail with 500 so
    // ARAF retries the delivery; the row stays 'failed' and is reprocessed rather than dropped.
    await db.from("payment_events").update({ process_status: "failed", error: "application not yet linked" }).eq("provider", "araf").eq("event_id", event.eventId);
    return { status: 500 as const };
  }
  // The signature proves the sender; this proves the event is about this partner, environment and order.
  const linkedOrder = session.orders as unknown as { order_number: string } | null;
  const mismatch = webhookBindingMismatch(
    { partnerId: session.partner_id as string | null, environment: session.environment as string, orderNumber: linkedOrder?.order_number ?? null },
    { partnerId: event.partnerId, livemode: event.livemode, merchantOrderReference: event.merchantOrderReference },
  );
  if (mismatch) {
    logger.error("araf.webhook_binding_mismatch", { reason: mismatch, eventId: event.eventId });
    await db.from("payment_events").update({ process_status: "ignored", error: `binding mismatch: ${mismatch}` }).eq("provider", "araf").eq("event_id", event.eventId);
    return { status: 200 as const };
  }
  const { data: result, error } = await db.rpc("araf_sync_partner_event", {
    p_session_id: session.id,
    p_event_id: event.eventId,
    p_resource_version: event.resourceVersion ?? -1,
    p_checkout_status: event.checkoutStatus ?? null,
    p_financing_status: event.financingStatus ?? null,
    p_vendor_payment_status: event.vendorPaymentStatus ?? null,
    p_release_status: event.releaseStatus ?? null,
    p_note: event.eventType ?? null,
  });
  await db
    .from("payment_events")
    .update({ process_status: error ? "failed" : "processed", error: error?.message ?? null, processed_at: new Date().toISOString() })
    .eq("provider", "araf")
    .eq("event_id", event.eventId);
  if (error) {
    logger.error("araf.sandbox_sync_failed", { error: error.message });
    return { status: 500 as const };
  }
  return { status: 200 as const, result };
}
