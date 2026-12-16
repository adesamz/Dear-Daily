import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { ArafUnavailableError, type ArafClient, type ArafCheckoutStatus, type ArafFinancingStatus, type ArafCreateSessionInput, type ArafStatus } from "./types";

const WEBHOOK_TOLERANCE_SECONDS = 300;

function configured() {
  const e = env();
  return e.APP_ENV !== "production" && e.PAYMENT_ENVIRONMENT === "test" && e.ARAF_SECRET_KEY?.startsWith("sk_test_") === true && !!e.ARAF_BASE_URL;
}

function apiBase() {
  const base = (env().ARAF_BASE_URL ?? "").replace(/\/+$/, "");
  if (!base) throw new ArafUnavailableError("Pay with ARAF sandbox base URL is not configured");
  return base.endsWith("/api/v1") ? base : `${base}/api/v1`;
}

function secretKey() {
  const key = env().ARAF_SECRET_KEY ?? "";
  if (!configured()) throw new ArafUnavailableError("Pay with ARAF sandbox is not configured for this deployment");
  return key;
}

function vendorReference() {
  const reference = env().ARAF_VENDOR_REFERENCE.trim();
  if (!reference) throw new ArafUnavailableError("Pay with ARAF vendor reference is missing");
  return reference;
}

async function request(path: string, init: RequestInit = {}) {
  let response: Response;
  try {
    response = await fetch(`${apiBase()}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${secretKey()}`,
        Accept: "application/json",
        ...(init.headers as Record<string, string> | undefined),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ArafUnavailableError("Pay with ARAF sandbox could not be reached");
  }
  const body = (await response.json().catch(() => null)) as ApiBody | null;
  return { response, body };
}

type Dict = { [key: string]: unknown };
type ApiBody = Dict & { error?: Dict };
type JsonObject = Dict;

function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function dict(value: unknown): Dict | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Dict) : undefined;
}

function responseError(body: ApiBody | null, status: number) {
  const code = typeof body?.error?.code === "string" ? body.error.code : `HTTP_${status}`;
  const correlation = typeof body?.error?.correlation_id === "string" ? ` (${body.error.correlation_id})` : "";
  return new ArafUnavailableError(`Pay with ARAF sandbox rejected the checkout: ${code}${correlation}`);
}

function safeCheckoutUrl(value: unknown): string {
  if (typeof value !== "string" || value.length > 2048) throw new ArafUnavailableError("Pay with ARAF returned an invalid checkout URL");
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) throw new Error("protocol");
    return url.toString();
  } catch {
    throw new ArafUnavailableError("Pay with ARAF returned an invalid checkout URL");
  }
}

function mapCheckoutStatus(status: unknown): ArafCheckoutStatus {
  switch (status) {
    case "CREATED": return "pending";
    case "OPEN": return "in_progress";
    case "COMPLETED": return "completed";
    case "CANCELLED":
    case "SUPERSEDED": return "cancelled";
    case "EXPIRED": return "expired";
    default: return "failed";
  }
}

function mapFinancingStatus(status: unknown): ArafFinancingStatus {
  switch (status) {
    case "FINANCING_APPROVED":
    case "APPROVED": return "approved";
    case "DECLINED": return "declined";
    case "FINANCING_BOOKED":
    case "BOOKED": return "booked";
    case "CUSTOMER_ACTION_REQUIRED":
    case "CREATED":
    case "IDENTITY_PENDING": return "not_started";
    default: return "pending";
  }
}

function legacyStatus(financing: ArafFinancingStatus, checkout: ArafCheckoutStatus): ArafStatus {
  if (financing === "approved") return "offer_available";
  if (financing === "declined") return "declined";
  if (financing === "booked") return "offer_accepted";
  if (checkout === "cancelled") return "cancelled";
  if (checkout === "expired") return "expired";
  if (checkout === "failed") return "failed";
  return "application_pending";
}

function signatureParts(value: string | null) {
  if (!value) return null;
  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const part of value.split(",")) {
    const [key, val] = part.trim().split("=", 2);
    if (key === "t" && /^\d+$/.test(val ?? "")) timestamp = Number(val);
    if (key === "v1" && /^[0-9a-f]{64}$/i.test(val ?? "")) signatures.push(val);
  }
  return timestamp !== null && signatures.length ? { timestamp, signatures } : null;
}

function equalHex(aHex: string, bHex: string) {
  const a = Buffer.from(aHex, "hex");
  const b = Buffer.from(bHex, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

function checkoutStatusForEvent(event: string): ArafCheckoutStatus | undefined {
  if (event === "application.created") return "pending";
  if (event === "application.cancelled" || event === "order.cancelled") return "cancelled";
  if (event === "application.expired") return "expired";
  return undefined;
}

function financingStatusForEvent(event: string): ArafFinancingStatus | undefined {
  if (event === "application.created") return "not_started";
  if (event === "application.action_required") return "pending";
  if (event === "application.declined") return "declined";
  if (event === "financing.approved") return "approved";
  if (event === "financing.booked") return "booked";
  if (event === "application.under_review" || event === "application.eligible" || event === "application.submitted") return "pending";
  return undefined;
}

export const sandboxClient: ArafClient = {
  environment: "sandbox",

  async createSession(input: ArafCreateSessionInput) {
    const linking = Boolean(input.customerReference || input.linkTokenHash);
    if (linking && (!input.customerReference || !input.linkTokenHash)) {
      throw new ArafUnavailableError("Pay with ARAF customer reference and link token must be sent together");
    }
    // Fail closed: never drop an ownership field silently, and never send it before ARAF confirms the contract.
    if (linking && env().ARAF_CUSTOMER_LINKING_CONTRACT !== "true") {
      throw new ArafUnavailableError("Pay with ARAF customer linking is not enabled for this deployment");
    }
    const vendor = vendorReference();
    const payload = {
      merchant_order_reference: input.orderNumber,
      currency: "NGN",
      amount: input.amountMinor,
      items: input.items.map((item) => ({
        sku: item.sku,
        name: item.name,
        quantity: item.quantity,
        unit_amount: item.unitPriceMinor,
        category: item.category,
        vendor_reference: vendor,
      })),
      customer: {
        email: input.customer.email,
        phone: input.customer.phone || undefined,
        first_name: input.customer.name.trim().split(/\s+/)[0] || undefined,
        last_name: input.customer.name.trim().split(/\s+/).slice(1).join(" ") || undefined,
      },
      return_url: input.returnUrl,
      cancel_url: input.cancelUrl,
      ...(input.customerReference && input.linkTokenHash
        ? { customer_reference: input.customerReference, customer_link_token_hash: input.linkTokenHash }
        : {}),
    };
    const idempotencyKey = `dd:${input.orderNumber}:${input.sessionId}`;
    const { response, body } = await request("/checkout/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(payload),
    });
    const duplicateSessionId = str(dict(body?.error?.details)?.session_id);
    if (response.status === 409 && body?.error?.code === "DUPLICATE_CHECKOUT" && duplicateSessionId) {
      // A resumed session carries another link token hash, so the customer could never link to it.
      if (linking) throw new ArafUnavailableError("A Pay with ARAF checkout for this order is already open. Please try again later.");
      const current = await request(`/checkout/sessions/${encodeURIComponent(duplicateSessionId)}`);
      const currentUrl = str(current.body?.checkout_url);
      if (!current.response.ok || !currentUrl) throw new ArafUnavailableError("An existing Pay with ARAF checkout could not be resumed");
      return {
        externalSessionId: duplicateSessionId,
        applicationReference: str(current.body?.application_reference),
        checkoutUrl: safeCheckoutUrl(currentUrl),
        expiresAt: str(current.body?.expires_at) ?? null,
        partnerId: str(dict(current.body?.partner)?.id),
      };
    }
    if (!response.ok) throw responseError(body, response.status);
    const sessionId = str(body?.session_id);
    const applicationReference = str(body?.application_reference);
    const checkoutUrlValue = str(body?.checkout_url);
    if (!sessionId || !applicationReference || !checkoutUrlValue) {
      throw new ArafUnavailableError("Pay with ARAF returned an incomplete checkout session");
    }
    return {
      externalSessionId: sessionId,
      applicationReference,
      partnerId: str(dict(body?.partner)?.id),
      checkoutUrl: safeCheckoutUrl(checkoutUrlValue),
      expiresAt: str(body?.expires_at) ?? null,
    };
  },

  async getStatus(externalSessionId: string) {
    const { response, body } = await request(`/checkout/sessions/${encodeURIComponent(externalSessionId)}`);
    if (!response.ok || !body) throw responseError(body, response.status);
    const checkout = mapCheckoutStatus(body.status);
    const financing = mapFinancingStatus(body.application_status);
    const version = body.resource_version;
    return {
      status: legacyStatus(financing, checkout),
      checkoutStatus: checkout,
      financingStatus: financing,
      resourceVersion: typeof version === "number" && Number.isSafeInteger(version) ? version : undefined,
    };
  },

  async verifyWebhook(rawBody: string, headers: Headers) {
    const parsed = signatureParts(headers.get("ARAF-Signature"));
    const timestamp = headers.get("ARAF-Timestamp");
    const eventId = headers.get("ARAF-Event-Id");
    if (!parsed || !timestamp || !eventId || Number(timestamp) !== parsed.timestamp) throw new ArafUnavailableError("Pay with ARAF webhook headers are invalid");
    if (Math.abs(Math.floor(Date.now() / 1000) - parsed.timestamp) > WEBHOOK_TOLERANCE_SECONDS) throw new ArafUnavailableError("Pay with ARAF webhook timestamp is stale");
    const secret = env().ARAF_WEBHOOK_SECRET;
    if (!secret) throw new ArafUnavailableError("Pay with ARAF webhook secret is not configured");
    const expected = createHmac("sha256", secret).update(`${parsed.timestamp}.${rawBody}`).digest("hex");
    if (!parsed.signatures.some((signature) => equalHex(expected, signature))) throw new ArafUnavailableError("Pay with ARAF webhook signature is invalid");

    let envelope: JsonObject;
    try { envelope = JSON.parse(rawBody); } catch { throw new ArafUnavailableError("Pay with ARAF webhook JSON is invalid"); }
    const data = dict(envelope.data);
    const eventType = str(envelope.event);
    const createdAt = str(envelope.created_at);
    const partnerId = str(envelope.partner_id);
    const resourceVersion = envelope.resource_version;
    const applicationReferenceValue = str(data?.application_reference);
    const merchantOrderReference = str(data?.merchant_order_reference);
    if (
      envelope.event_id !== eventId ||
      !eventType ||
      !createdAt ||
      typeof resourceVersion !== "number" ||
      !Number.isSafeInteger(resourceVersion) ||
      !partnerId ||
      envelope.livemode !== false ||
      !applicationReferenceValue ||
      !merchantOrderReference ||
      !data
    ) throw new ArafUnavailableError("Pay with ARAF webhook payload is malformed");

    const financing = financingStatusForEvent(eventType);
    const checkout = checkoutStatusForEvent(eventType);
    const vendorPaymentStatus = eventType === "vendor.payment_confirmed" ? "payment_confirmed"
      : eventType === "vendor.payment_pending" ? "payment_pending"
      : eventType === "vendor.payment_failed" || eventType === "vendor.payment_reversed" ? "payment_failed"
      : undefined;
    const releaseStatus = eventType === "goods.release_authorized" ? "release_authorized"
      : eventType === "goods.release_suspended" ? "release_suspended"
      : undefined;
    const safeFinancing = financing ?? "not_started";
    const safeCheckout = checkout ?? "pending";

    return {
      eventId,
      externalSessionId: str(data.checkout_session_id) ?? "",
      status: legacyStatus(safeFinancing, safeCheckout),
      occurredAt: createdAt,
      eventType,
      applicationReference: applicationReferenceValue,
      merchantOrderReference,
      partnerId,
      resourceVersion,
      livemode: false,
      test: envelope.test === true,
      checkoutStatus: checkout,
      financingStatus: financing,
      vendorPaymentStatus,
      releaseStatus,
      releaseReference: str(data.release_reference),
    };
  },
};

export { configured as sandboxArafConfigured };
