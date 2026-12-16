import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { createHmac } from "node:crypto";

const WEBHOOK_SECRET = "whsec_unit_test_only_not_real";
const API_KEY = "sk_test_unit_test_only_not_real";

const { testEnv } = vi.hoisted(() => ({
  testEnv: {
    APP_ENV: "development",
    PAYMENT_ENVIRONMENT: "test",
    ARAF_BASE_URL: "https://pay-with-araf.onrender.com/api/v1",
    ARAF_SECRET_KEY: "sk_test_unit_test_only_not_real",
    ARAF_WEBHOOK_SECRET: "whsec_unit_test_only_not_real",
    ARAF_VENDOR_REFERENCE: "self",
    ARAF_CUSTOMER_LINKING_CONTRACT: "false" as "true" | "false",
  },
}));

vi.mock("@/lib/env", () => ({ env: () => testEnv }));

import { sandboxClient } from "@/lib/payments/araf/sandbox-client";
import { ArafUnavailableError } from "@/lib/payments/araf/types";

const CHECKOUT = {
  sessionId: "11111111-1111-4111-8111-111111111111",
  orderNumber: "DD-1024",
  amountMinor: 500000,
  currency: "NGN",
  customer: { name: "Ada Obi", email: "ada@example.com", phone: "+2348030000001" },
  items: [{ sku: "DD-BOX-3", name: "Box of 3", quantity: 2, unitPriceMinor: 250000, category: "groceries", vendorReference: "self" }],
  returnUrl: "https://dear-daily-demo.vercel.app/checkout/confirmation?order=DD-1024",
  cancelUrl: "https://dear-daily-demo.vercel.app/checkout/payment?order=DD-1024",
};

function signed(event: Record<string, unknown>, timestamp = Math.floor(Date.now() / 1000)) {
  const raw = JSON.stringify(event);
  const sig = createHmac("sha256", WEBHOOK_SECRET).update(`${timestamp}.${raw}`).digest("hex");
  const headers = new Headers({
    "ARAF-Signature": `t=${timestamp},v1=${sig}`,
    "ARAF-Timestamp": String(timestamp),
    "ARAF-Event-Id": String(event.event_id),
  });
  return { raw, headers };
}

const event = (overrides: Record<string, unknown> = {}) => ({
  event_id: "evt_test_1",
  event: "application.created",
  version: "1.0",
  created_at: new Date().toISOString(),
  livemode: false,
  partner_id: "partner_1",
  resource_version: 0,
  data: {
    application_reference: "ARAF-2026-000010",
    merchant_order_reference: "DD-1024",
    checkout_session_id: "cs_test_abc",
  },
  ...overrides,
});

describe("Pay with ARAF sandbox client", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates a checkout session with the documented body, Bearer key and Idempotency-Key", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          session_id: "cs_test_abc",
          application_reference: "ARAF-2026-000010",
          checkout_url: "https://pay-with-araf.onrender.com/c/cs_test_abc",
          status: "CREATED",
          expires_at: "2026-12-17T00:00:00.000Z",
          partner: { id: "partner_1", name: "Dear & Daily" },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );
    const result = await sandboxClient.createSession(CHECKOUT);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://pay-with-araf.onrender.com/api/v1/checkout/sessions");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe(`Bearer ${API_KEY}`);
    expect(init.headers["Idempotency-Key"]).toBe("dd:DD-1024:11111111-1111-4111-8111-111111111111");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ merchant_order_reference: "DD-1024", currency: "NGN", amount: 500000, return_url: CHECKOUT.returnUrl, cancel_url: CHECKOUT.cancelUrl });
    expect(body.items[0]).toMatchObject({ sku: "DD-BOX-3", unit_amount: 250000, quantity: 2, category: "groceries", vendor_reference: "self" });
    expect(body).not.toHaveProperty("customer.bvn");
    expect(result).toMatchObject({ externalSessionId: "cs_test_abc", applicationReference: "ARAF-2026-000010", partnerId: "partner_1" });
  });

  it("refuses a checkout URL on an unsafe scheme", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ session_id: "cs_test_x", application_reference: "ARAF-2026-000011", checkout_url: "javascript:alert(1)" }), { status: 201 }),
    );
    await expect(sandboxClient.createSession(CHECKOUT)).rejects.toBeInstanceOf(ArafUnavailableError);
  });

  it("surfaces ARAF error codes with the correlation id and never the raw body", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "RETURN_URL_NOT_APPROVED", correlation_id: "corr-1", message: "secret detail" } }), { status: 422 }),
    );
    const failure = sandboxClient.createSession(CHECKOUT);
    await expect(failure).rejects.toThrow("RETURN_URL_NOT_APPROVED");
    await expect(failure).rejects.toThrow("corr-1");
    const message = await failure.catch((e: Error) => e.message);
    expect(message).not.toContain("secret detail");
  });

  it("accepts a correctly signed partner event", async () => {
    const { raw, headers } = signed(event());
    const parsed = await sandboxClient.verifyWebhook(raw, headers);
    expect(parsed).toMatchObject({ eventId: "evt_test_1", applicationReference: "ARAF-2026-000010", checkoutStatus: "pending", financingStatus: "not_started" });
  });

  it("rejects a tampered body", async () => {
    const { headers, raw } = signed(event());
    await expect(sandboxClient.verifyWebhook(raw.replace("DD-1024", "DD-9999"), headers)).rejects.toThrow(/signature/);
  });

  it("rejects stale timestamps", async () => {
    const old = Math.floor(Date.now() / 1000) - 3600;
    const { raw, headers } = signed(event(), old);
    await expect(sandboxClient.verifyWebhook(raw, headers)).rejects.toThrow(/stale/);
  });

  it("rejects a live-mode event in the sandbox", async () => {
    const { raw, headers } = signed(event({ livemode: true }));
    await expect(sandboxClient.verifyWebhook(raw, headers)).rejects.toThrow(/malformed/);
  });

  it("never maps any partner event to a settlement or payment confirmation", async () => {
    const { raw, headers } = signed(event({ event: "vendor.payment_confirmed", event_id: "evt_test_2", data: { application_reference: "ARAF-2026-000010", merchant_order_reference: "DD-1024" } }));
    const parsed = await sandboxClient.verifyWebhook(raw, headers);
    expect(parsed.settlement).toBeUndefined();
    expect(parsed.vendorPaymentStatus).toBe("payment_confirmed");
    expect(parsed.releaseStatus).toBeUndefined();
  });
});
