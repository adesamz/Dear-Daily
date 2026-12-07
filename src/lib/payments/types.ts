export type ProviderId = "paystack" | "flutterwave" | "bank_transfer" | "araf";

export type PaymentRecord = {
  id: string;
  order_id: string;
  provider: ProviderId;
  reference: string;
  amount_minor: number;
  currency: string;
  status: string;
  environment: "test" | "live";
  provider_transaction_id: string | null;
  paid_amount_minor: number | null;
};

export type OrderForPayment = {
  id: string;
  order_number: string;
  email: string;
  phone: string;
  full_name: string;
  total_minor: number;
  currency: string;
  tracking_token: string;
};

export type InitializeResult =
  | { kind: "redirect"; url: string }
  | { kind: "instructions" }; // e.g. bank transfer: show details in-app

export type VerifyStatus = "success" | "failed" | "abandoned" | "pending" | "reversed" | "not_found";

export type VerifyResult = {
  status: VerifyStatus;
  amountMinor: number | null;
  currency: string | null;
  providerTransactionId: string | null;
  channel: string | null;
  raw: unknown;
  message?: string;
};

export type WebhookParseResult =
  | { valid: false; reason: string }
  | { valid: true; eventId: string; eventType: string; reference: string | null; payload: unknown };

export type RefundResult = { ok: boolean; providerRefundId?: string; pending?: boolean; error?: string };

/** Shared contract every payment provider adapter implements. */
export interface PaymentAdapter {
  id: ProviderId;
  /** True when the server holds the credentials this adapter needs. */
  isConfigured(): boolean;
  initialize(args: { order: OrderForPayment; payment: PaymentRecord; returnUrl: string }): Promise<InitializeResult>;
  verify(payment: PaymentRecord): Promise<VerifyResult>;
  parseWebhook(rawBody: string, headers: Headers): Promise<WebhookParseResult>;
  refund?(payment: PaymentRecord, amountMinor: number): Promise<RefundResult>;
}

export class PaymentProviderError extends Error {
  constructor(public provider: string, message: string, public httpStatus?: number) {
    super(`${provider}: ${message}`);
    this.name = "PaymentProviderError";
  }
}
