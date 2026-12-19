import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { ArafUnavailableError, type ArafClient, type ArafStatus, type ArafWebhookEvent } from "./types";

/**
 * ARAF SANDBOX CLIENT. Talks to Pay with ARAF's documented sandbox API (sk_test_ keys, fake customers,
 * simulated payments). Refused in production; production uses the live client once the Bank approves go-live.
 * Docs: https://docs.pay.araf.ng
 */
const DEFAULT_BASE_URL = "https://pay-with-araf.onrender.com/api/v1";
const TOLERANCE_SECONDS = 300;

/** Events that carry no state change for us (fulfilment / equity bookkeeping): acknowledged, not applied. */
export class ArafIgnoredEvent extends Error {
  constructor(event: string) {
    super(`ARAF event not applied: ${event}`);
    this.name = "ArafIgnoredEvent";
  }
}

/**
 * ARAF event -> our status. `goods.release_authorized` is the only event that marks an order settled,
 * because ARAF only authorises release after the vendor payment is confirmed and contract conditions are met.
 */
const EVENT_STATUS: Record<string, ArafStatus | null> = {
  "application.created": "application_pending",
  "application.action_required": "application_in_progress",
  "application.under_review": "under_review",
  "application.eligible": "offer_available",
  // Submitted to Pay with ARAF: an open application, not an approval.
  "application.submitted": "submitted",
  "application.equity_confirmed": "offer_accepted",
  "application.declined": "declined",
  "application.cancelled": "cancelled",
  "application.expired": "expired",
  "financing.approved": "offer_accepted",
  "financing.booked": "offer_accepted",
  "vendor.payment_pending": "settlement_pending",
  "vendor.payment_confirmed": "settlement_pending",
  "vendor.payment_failed": "failed",
  "vendor.payment_reversed": "reversed",
  "goods.release_authorized": "settled",
  "goods.release_suspended": "reversed",
  "order.cancelled": "cancelled",
  "refund.initiated": "reversed",
  "refund.completed": "reversed",
  "goods.dispatched": null,
  "goods.delivered": null,
};

type ArafItem = { sku: string; name: string; quantity: number; unit_amount: number; category: string; vendor_reference: string };

function customerNameFields(fullName: string) {
  const [firstName, ...lastParts] = fullName.trim().split(/\s+/).filter(Boolean);
  const lastName = lastParts.join(" ");
  // ARAF accepts these fields optionally, with an 80-character limit each.
  if (!firstName || firstName.length > 80 || lastName.length > 80) return {};
  return { first_name: firstName, ...(lastName ? { last_name: lastName } : {}) };
}

/**
 * Vercel/Node can temporarily return EBUSY or EAI_AGAIN from the OS DNS resolver.
 * Retry only those transient resolver failures. Keep the same request body and
 * Idempotency-Key across attempts so a lost response cannot create a duplicate session.
 */
function networkErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 4; depth += 1) {
    if (!current || typeof current !== "object") break;
    const candidate = current as { code?: unknown; cause?: unknown };
    if (typeof candidate.code === "string") return candidate.code;
    current = candidate.cause;
  }
  return undefined;
}

async function fetchArafWithDnsRetry(url: string, init: RequestInit): Promise<Response> {
  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
    } catch (error) {
      const code = networkErrorCode(error);
      const retryable = code === "EBUSY" || code === "EAI_AGAIN";
      if (!retryable || attempt === maxAttempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 400));
    }
  }
  throw new ArafUnavailableError("ARAF request failed after DNS retries");
}

function baseUrl() {
  return env().ARAF_BASE_URL || DEFAULT_BASE_URL;
}

export function arafSandboxBaseUrl() {
  return baseUrl();
}

export function arafSandboxKey() {
  return secretKey();
}

function secretKey() {
  const key = env().ARAF_SECRET_KEY;
  if (!key || !key.startsWith("sk_test_")) throw new ArafUnavailableError("ARAF_SECRET_KEY (sk_test_…) is not configured");
  return key;
}

type ReleaseAuthorization = {
  status?: string;
  release_authorized?: boolean;
  application_reference?: string;
  merchant_order_reference?: string;
  payment_reference?: string;
  payment_status?: string;
  vendor_payment_amount?: number;
  currency?: string;
  simulated?: boolean;
  livemode?: boolean;
};

/**
 * A signed release webhook is a notification, not the authority to release goods.
 * Confirm the release against Pay with ARAF's tenant-scoped partner API before
 * allowing the commerce database to mark the order settled.
 */
async function getVerifiedRelease(reference: string): Promise<ReleaseAuthorization> {
  const response = await fetchArafWithDnsRetry(`${baseUrl()}/releases/${encodeURIComponent(reference)}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${secretKey()}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });
  const payload = (await response.json().catch(() => null)) as ReleaseAuthorization | null;
  if (!response.ok || !payload) {
    throw new ArafUnavailableError(`Pay with ARAF release verification failed (HTTP ${response.status})`);
  }
  return payload;
}

function verifyArafSignature(rawBody: string, header: string | null, secret: string, now = Math.floor(Date.now() / 1000)) {
  if (!header) return false;
  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const [key, value] = part.trim().split("=", 2);
    if (key === "t" && /^\d+$/.test(value)) timestamp = Number(value);
    else if (key === "v1" && /^[0-9a-f]{64}$/.test(value)) signatures.push(value);
  }
  if (timestamp === null || signatures.length === 0) return false;
  if (Math.abs(now - timestamp) > TOLERANCE_SECONDS) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest();
  return signatures.some((sig) => {
    const candidate = Buffer.from(sig, "hex");
    return candidate.length === expected.length && timingSafeEqual(candidate, expected);
  });
}

export const sandboxClient: ArafClient = {
  environment: "sandbox",

  async createSession(input) {
    if (input.items.length < 1 || input.items.length > 50) {
      throw new ArafUnavailableError("ARAF checkout requires between 1 and 50 cart items");
    }
    const missing = input.items.filter((i) => !i.sku || !i.category || !i.vendorReference).map((i) => i.name);
    if (missing.length > 0) throw new ArafUnavailableError(`Pay with ARAF needs SKU, category and vendor for: ${missing.join(", ")}`);
    const itemTotal = input.items.reduce((total, item) => total + item.unitPriceMinor * item.quantity, 0);
    if (
      !Number.isSafeInteger(input.amountMinor) ||
      input.items.some((item) =>
        !Number.isSafeInteger(item.unitPriceMinor) ||
        item.unitPriceMinor <= 0 ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 1000
      ) ||
      !Number.isSafeInteger(itemTotal) ||
      itemTotal !== input.amountMinor
    ) {
      throw new ArafUnavailableError("ARAF cart total must exactly equal the sum of item prices and quantities");
    }
    const items: ArafItem[] = input.items.map((i) => ({
      sku: i.sku!,
      name: i.name,
      quantity: i.quantity,
      unit_amount: i.unitPriceMinor,
      category: i.category!,
      vendor_reference: i.vendorReference!,
    }));
    const res = await fetchArafWithDnsRetry(`${baseUrl()}/checkout/sessions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey()}`,
        "Idempotency-Key": `order-${input.orderNumber}-${input.sessionId}`.slice(0, 128).replace(/[^A-Za-z0-9_\-:.]/g, "-"),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        merchant_order_reference: input.orderNumber,
        currency: input.currency,
        amount: input.amountMinor,
        items,
        customer: {
          email: input.customer.email,
          phone: input.customer.phone || undefined,
          ...customerNameFields(input.customer.name),
        },
        return_url: input.returnUrl,
        cancel_url: input.cancelUrl,
        // Binds the checkout to this Dear & Daily customer: Pay with ARAF shows it only to the same customer, signed
        // in through Dear & Daily. sha256("dd-customer:" + Dear & Daily user ID); the raw ID never leaves us.
        // Demo switch: ARAF_SEND_CUSTOMER_REFERENCE=false leaves it out, for a Pay with ARAF API that predates it.
        ...(input.customerReference && process.env.ARAF_SEND_CUSTOMER_REFERENCE !== "false"
          ? { customer_reference: input.customerReference }
          : {}),
      }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      session_id?: string;
      application_reference?: string;
      checkout_url?: string;
      expires_at?: string;
      error?: {
        code?: string;
        message?: string;
        correlation_id?: string;
        details?: {
          errors?: string[];
          fields?: Array<{ path?: string; message?: string }>;
        };
      };
    };
    if (!res.ok || !body.application_reference || !body.checkout_url) {
      const code = body.error?.code ?? res.status;
      const reasons = body.error?.details?.errors?.filter((reason) => typeof reason === "string").join(",");
      const fields = body.error?.details?.fields
        ?.filter((field) => typeof field.path === "string" && typeof field.message === "string")
        .map((field) => `${field.path}: ${field.message}`)
        .join("; ");
      const providerMessage = body.error?.message?.slice(0, 200);
      const correlationId = body.error?.correlation_id ?? res.headers.get("x-correlation-id");
      const diagnostics = [
        providerMessage,
        reasons,
        fields ? `fields=${fields}` : undefined,
        `http_status=${res.status}`,
        correlationId ? `correlation_id=${correlationId}` : undefined,
      ].filter(Boolean).join(" | ");
      throw new ArafUnavailableError(`ARAF rejected the checkout: ${code}${diagnostics ? ` (${diagnostics})` : ""}`);
    }
    return { externalSessionId: body.application_reference, checkoutUrl: body.checkout_url, expiresAt: body.expires_at ?? null };
  },

  async getStatus() {
    throw new ArafUnavailableError("Status is read from signed webhooks in this integration");
  },

  async verifyWebhook(rawBody, headers) {
    const secret = env().ARAF_WEBHOOK_SECRET;
    if (!secret) throw new ArafUnavailableError("ARAF_WEBHOOK_SECRET not configured");
    if (!verifyArafSignature(rawBody, headers.get("araf-signature"), secret)) throw new ArafUnavailableError("webhook rejected: bad signature");
    const evt = JSON.parse(rawBody) as {
      event_id?: string; event?: string; created_at?: string; livemode?: boolean;
      data?: {
        application_reference?: string;
        merchant_order_reference?: string;
        release_reference?: string;
        payment_reference?: string;
        vendor_payment_amount?: number;
        currency?: string;
        status?: string;
      };
    };
    if (evt.livemode !== false) throw new ArafUnavailableError("webhook rejected: not a sandbox event");
    if (!evt.event_id || !evt.event || !evt.data?.application_reference) throw new ArafUnavailableError("webhook rejected: malformed event");
    if (!(evt.event in EVENT_STATUS)) throw new ArafIgnoredEvent(evt.event);
    const status = EVENT_STATUS[evt.event];
    if (status === null) throw new ArafIgnoredEvent(evt.event);
    let settlement: ArafWebhookEvent["settlement"];
    if (evt.event === "goods.release_authorized") {
      const releaseReference = evt.data.release_reference;
      if (typeof releaseReference !== "string" || !releaseReference) {
        throw new ArafUnavailableError("webhook rejected: release reference missing");
      }
      const release = await getVerifiedRelease(releaseReference);
      if (
        release.status !== "AUTHORIZED" ||
        release.release_authorized !== true ||
        release.payment_status !== "CONFIRMED" ||
        release.simulated !== true ||
        release.livemode !== false ||
        release.application_reference !== evt.data.application_reference ||
        (typeof evt.data.merchant_order_reference === "string" && release.merchant_order_reference !== evt.data.merchant_order_reference) ||
        (typeof evt.data.payment_reference === "string" && release.payment_reference !== evt.data.payment_reference) ||
        !release.payment_reference ||
        !Number.isSafeInteger(release.vendor_payment_amount) ||
        (release.vendor_payment_amount ?? 0) <= 0 ||
        (typeof evt.data.vendor_payment_amount === "number" && release.vendor_payment_amount !== evt.data.vendor_payment_amount) ||
        (typeof evt.data.currency === "string" && release.currency !== evt.data.currency)
      ) {
        throw new ArafUnavailableError("webhook rejected: release does not match the authoritative sandbox release record");
      }
      settlement = {
        reference: release.payment_reference,
        amountMinor: release.vendor_payment_amount!,
        currency: release.currency ?? "NGN",
      };
    }
    const event: ArafWebhookEvent = {
      eventId: evt.event_id,
      externalSessionId: evt.data.application_reference,
      status,
      occurredAt: evt.created_at ?? new Date().toISOString(),
      settlement,
    };
    return event;
  },
};
