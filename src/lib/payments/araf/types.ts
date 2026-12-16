/**
 * Pay with ARAF — provider-neutral contract.
 *
 * The sandbox client speaks the documented Pay with ARAF merchant API. The financing journey is
 * deliberately separate from checkout/session status and remains disabled until the official
 * financing integration is approved.
 */
export const ARAF_STATUSES = [
  "initiated", "application_pending", "application_in_progress", "under_review", "offer_available",
  "offer_accepted", "declined", "settlement_pending", "settled", "failed", "expired", "cancelled", "reversed",
] as const;
export type ArafStatus = (typeof ARAF_STATUSES)[number];
export type ArafCheckoutStatus = 'initiated' | 'pending' | 'in_progress' | 'cancelled' | 'expired' | 'failed' | 'completed';
export type ArafFinancingStatus = 'not_started' | 'pending' | 'approved' | 'declined' | 'booked';
export type ArafVendorPaymentStatus = 'payment_pending' | 'payment_confirmed' | 'payment_failed';
export type ArafReleaseStatus = 'release_pending' | 'release_authorized' | 'release_suspended';

export type ArafCreateSessionInput = {
  sessionId: string; // our araf_checkout_sessions.id
  orderNumber: string;
  amountMinor: number;
  currency: string;
  customer: { name: string; email: string; phone: string }; // only what is needed to start ARAF's hosted journey
  items: { sku: string; name: string; quantity: number; unitPriceMinor: number; category: string; vendorReference: string }[];
  returnUrl: string;
  cancelUrl: string;
  /** Contract field (unconfirmed by ARAF). Sent only when ARAF_CUSTOMER_LINKING_CONTRACT is "true". */
  customerReference?: string;
  /** SHA-256 of the single-use link token. The raw token never leaves the browser redirect. */
  linkTokenHash?: string;
};

export type ArafCreateSessionResult = { externalSessionId: string; applicationReference?: string; partnerId?: string; checkoutUrl: string; expiresAt: string | null };

export type ArafStatusResult = {
  status: ArafStatus;
  checkoutStatus?: ArafCheckoutStatus;
  financingStatus?: ArafFinancingStatus;
  vendorPaymentStatus?: ArafVendorPaymentStatus | null;
  releaseStatus?: ArafReleaseStatus | null;
  resourceVersion?: number;
  settlement?: { reference: string; amountMinor: number; currency: string };
  offerSummary?: Record<string, unknown>;
};

export type ArafWebhookEvent = {
  eventId: string;
  externalSessionId?: string;
  status?: ArafStatus;
  occurredAt: string;
  eventType?: string;
  applicationReference?: string | null;
  merchantOrderReference?: string | null;
  partnerId?: string;
  resourceVersion?: number;
  livemode?: boolean;
  test?: boolean;
  checkoutStatus?: ArafCheckoutStatus;
  financingStatus?: ArafFinancingStatus;
  vendorPaymentStatus?: ArafVendorPaymentStatus;
  releaseStatus?: ArafReleaseStatus;
  releaseReference?: string;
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
