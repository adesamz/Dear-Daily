import "server-only";
import type { PaymentAdapter } from "./types";

/**
 * Manual bank transfer. Payment stays pending until an authorised officer verifies the credit on the
 * bank statement (verify_bank_transfer). A customer-uploaded receipt NEVER marks an order as paid.
 * Automated transfer verification (e.g. virtual accounts) can be added as another adapter later.
 */
export const bankTransfer: PaymentAdapter = {
  id: "bank_transfer",
  isConfigured: () => true,
  async initialize() {
    return { kind: "instructions" };
  },
  async verify() {
    return { status: "pending", amountMinor: null, currency: null, providerTransactionId: null, channel: "bank_transfer", raw: null };
  },
  async parseWebhook() {
    return { valid: false, reason: "bank transfer has no webhooks" };
  },
};
