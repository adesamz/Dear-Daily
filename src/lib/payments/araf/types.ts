/**
 * Pay with ARAF — provider-neutral contract.
 *
 * The sandbox client implements Pay with ARAF's documented partner API. The separate production/live
 * client remains disabled pending Bank approval and production credentials. The status vocabulary
 * mirrors the commerce-side state machine (araf_checkout_sessions.status).
 */
export const ARAF_STATUSES = [
  "initiated", "application_pending", "application_in_progress", "submitted", "under_review", "offer_available",
  "offer_accepted", "declined", "settlement_pending", "settled", "failed", "expired", "cancelled", "reversed",
] as const;
export type ArafStatus = (typeof ARAF_STATUSES)[number];

export type ArafCreateSessionInput = {
  sessionId: string; // our araf_checkout_sessions.id
  orderNumber: string;
  amountMinor: number;
  currency: string;
  customer: { name: string; email: string; phone: string };
  items: { name: string; quantity: number; unitPriceMinor: number; sku?: string; category?: string; vendorReference?: string }[];
  returnUrl: string;
  cancelUrl: string;
  /** Opaque DD customer reference (sha256 hex). Sent for secure DD-originated identity binding. */
  customerReference?: string;
};

export type ArafCreateSessionResult = { externalSessionId: string; checkoutUrl: string; expiresAt: string | null };

export type ArafStatusResult = {
  status: ArafStatus;
  settlement?: { reference: string; amountMinor: number; currency: string };
  offerSummary?: Record<string, unknown>;
};

export type ArafWebhookEvent = {
  eventId: string;
  externalSessionId: string;
  status: ArafStatus;
  occurredAt: string;
  settlement?: { reference: string; amountMinor: number; currency: string };
  offerSummary?: Record<string, unknown>;
};

export interface ArafClient {
  environment: "sandbox" | "production";
  createSession(input: ArafCreateSessionInput): Promise<ArafCreateSessionResult>;
  getStatus(externalSessionId: string): Promise<ArafStatusResult>;
  /** Must verify signature AND freshness (replay protection) before returning an event. */
  verifyWebhook(rawBody: string, headers: Headers): Promise<ArafWebhookEvent>;
}

export class ArafUnavailableError extends Error {
  constructor(message = "Pay with ARAF is not available") {
    super(message);
    this.name = "ArafUnavailableError";
  }
}
