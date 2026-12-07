import "server-only";
import { randomUUID } from "node:crypto";
import { env, siteUrl } from "@/lib/env";
import { verifySignature } from "./signature";
import { ARAF_STATUSES, ArafUnavailableError, type ArafClient, type ArafStatus, type ArafWebhookEvent } from "./types";

/**
 * ARAF SANDBOX SIMULATOR — for development and testing only. Refused in production builds.
 * The "hosted journey" is an in-app page (/checkout/araf-simulator) clearly labelled as a simulation.
 * Status changes are delivered as signed webhooks to /api/webhooks/araf, exercising the same
 * verification, idempotency and settlement code paths as a real integration.
 */
export const simulatorClient: ArafClient = {
  environment: "sandbox",

  async createSession(input) {
    assertSimulatorAllowed();
    const externalSessionId = `sim_${randomUUID()}`;
    return {
      externalSessionId,
      checkoutUrl: `${siteUrl()}/checkout/araf-simulator?session=${encodeURIComponent(input.sessionId)}`,
      expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    };
  },

  async getStatus() {
    // The simulator is webhook-driven; the database holds the authoritative simulated state.
    throw new ArafUnavailableError("Simulator status is delivered by webhook");
  },

  async verifyWebhook(rawBody, headers) {
    assertSimulatorAllowed();
    const secret = env().ARAF_WEBHOOK_SECRET;
    if (!secret) throw new ArafUnavailableError("ARAF_WEBHOOK_SECRET not configured");
    const check = verifySignature(secret, rawBody, headers.get("x-araf-signature"));
    if (!check.ok) throw new ArafUnavailableError(`webhook rejected: ${check.reason}`);
    const evt = JSON.parse(rawBody) as ArafWebhookEvent;
    if (!evt.eventId || !evt.externalSessionId || !ARAF_STATUSES.includes(evt.status as ArafStatus)) {
      throw new ArafUnavailableError("webhook rejected: malformed event");
    }
    return evt;
  },
};

export function assertSimulatorAllowed() {
  if (process.env.NODE_ENV === "production" || env().ARAF_MODE !== "simulator") {
    throw new ArafUnavailableError("The ARAF simulator is disabled in this environment");
  }
}
