"use server";

import { randomUUID } from "node:crypto";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { signPayload } from "@/lib/payments/araf/signature";
import { assertSimulatorAllowed } from "@/lib/payments/araf/simulator-client";
import { handleArafWebhook } from "@/lib/payments/araf/service";
import type { ArafStatus, ArafWebhookEvent } from "@/lib/payments/araf/types";

const SCENARIOS: Record<string, ArafStatus[]> = {
  approve_and_settle: ["application_in_progress", "under_review", "offer_available", "offer_accepted", "settlement_pending", "settled"],
  approve_only: ["application_in_progress", "under_review", "offer_available", "offer_accepted", "settlement_pending"],
  settle_wrong_amount: ["application_in_progress", "under_review", "offer_available", "offer_accepted", "settlement_pending", "settled"],
  decline: ["application_in_progress", "under_review", "declined"],
  cancel: ["cancelled"],
  expire: ["expired"],
};

/**
 * SIMULATOR ONLY. Emits signed webhook events through the same verification + idempotency + settlement
 * path used for real webhooks. Refused in production and when ARAF_MODE is not "simulator".
 */
export async function runArafScenario(sessionId: string, scenario: string): Promise<{ ok: boolean; message: string; final?: string }> {
  try {
    assertSimulatorAllowed();
  } catch {
    return { ok: false, message: "The ARAF simulator is disabled in this environment." };
  }
  const steps = SCENARIOS[scenario];
  if (!steps) return { ok: false, message: "Unknown scenario." };
  const db = createAdminClient();
  const { data: session } = await db
    .from("araf_checkout_sessions")
    .select("id, external_session_id, status, environment, payments(amount_minor, currency)")
    .eq("id", sessionId)
    .maybeSingle();
  if (!session?.external_session_id || session.environment !== "sandbox") return { ok: false, message: "Simulator session not found." };
  const pay = session.payments as unknown as { amount_minor: number; currency: string };
  const secret = env().ARAF_WEBHOOK_SECRET!;
  const log: string[] = [];
  for (const status of steps) {
    const evt: ArafWebhookEvent = {
      eventId: `simevt_${randomUUID()}`,
      externalSessionId: session.external_session_id,
      status,
      occurredAt: new Date().toISOString(),
      ...(status === "settled"
        ? { settlement: { reference: `SIMSETTLE-${randomUUID().slice(0, 8).toUpperCase()}`, amountMinor: scenario === "settle_wrong_amount" ? pay.amount_minor - 100 : pay.amount_minor, currency: pay.currency } }
        : {}),
      ...(status === "offer_available" ? { offerSummary: { simulated: true, note: "Illustrative simulator offer — not a real financing offer" } } : {}),
    };
    const body = JSON.stringify(evt);
    const res = await handleArafWebhook(body, new Headers({ "x-araf-signature": signPayload(secret, body), "content-type": "application/json" }));
    log.push(`${status}:${res.status}`);
    if (res.status !== 200) break;
  }
  const { data: after } = await db.from("araf_checkout_sessions").select("status").eq("id", sessionId).single();
  return { ok: true, message: log.join(" → "), final: after?.status };
}
