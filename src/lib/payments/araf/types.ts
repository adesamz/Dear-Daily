/**
 * Pay with ARAF — provider-neutral contract.
 *
 * IMPORTANT: ARAF's production API documentation and credentials have NOT been provided. Nothing here
 * describes real ARAF endpoints. The status vocabulary mirrors the commerce-side state machine
 * (araf_checkout_sessions.status). When ARAF supplies its API, implement `ArafClient` in live-client.ts
 * and map ARAF's statuses onto ArafStatus.
 */
export const ARAF_STATUSES = [
  "initiated", "application_pending", "application_in_progress", "under_review", "offer_available",
  "offer_accepted", "declined", "settlement_pending", "settled", "failed", "expired", "cancelled", "reversed",
] as const;
export type ArafStatus = (typeof ARAF_STATUSES)[number];

export type ArafCreateSessionInput = {
  sessionId: string; // our araf_checkout_sessions.id
  orderNumber: string;
  amountMinor: number;
  currency: string;
  customer: { name: string; email: string; phone: string; bvn?: string }; // sandbox BVN is transient and never stored
  items: { name: string; quantity: number; unitPriceMinor: number; sku?: string; category?: string; vendorReference?: string }[];
  returnUrl: string;
  cancelUrl: string;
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
