import { afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { isArafSandboxTestBvn } from "@/lib/payments/araf/sandbox-identities";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  env: () => ({ ARAF_WEBHOOK_SECRET: "whsec_unit_test", ARAF_SECRET_KEY: "sk_test_unit", ARAF_BASE_URL: "" }),
}));

const { sandboxClient, ArafIgnoredEvent } = await import("@/lib/payments/araf/sandbox-client");
const { ArafUnavailableError } = await import("@/lib/payments/araf/types");

const SECRET = "whsec_unit_test";

afterEach(() => {
  vi.restoreAllMocks();
});

function signed(body: object, t = Math.floor(Date.now() / 1000), secret = SECRET) {
  const raw = JSON.stringify(body);
  const v1 = createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex");
  return { raw, headers: new Headers({ "ARAF-Signature": `t=${t},v1=${v1}` }) };
}

const release = {
  event_id: "evt_test_1",
  event: "goods.release_authorized",
  created_at: "2026-12-09T10:00:00.000Z",
  livemode: false,
  data: {
    application_reference: "ARAF-2026-000002",
    release_reference: "REL-000009",
    vendor_payment_amount: 45000000,
    currency: "NGN",
  },
};

describe("ARAF sandbox webhook verification", () => {
  it("accepts a correctly signed release and maps it to settled", async () => {
    const { raw, headers } = signed(release);
    const evt = await sandboxClient.verifyWebhook(raw, headers);
    expect(evt.eventId).toBe("evt_test_1");
    expect(evt.externalSessionId).toBe("ARAF-2026-000002");
    expect(evt.status).toBe("settled");
    expect(evt.settlement).toEqual({ reference: "REL-000009", amountMinor: 45000000, currency: "NGN" });
  });

  it("rejects a message signed with the wrong secret", async () => {
    const { raw, headers } = signed(release, undefined, "whsec_wrong");
    await expect(sandboxClient.verifyWebhook(raw, headers)).rejects.toBeInstanceOf(ArafUnavailableError);
  });

  it("rejects a stale timestamp", async () => {
    const { raw, headers } = signed(release, Math.floor(Date.now() / 1000) - 600);
    await expect(sandboxClient.verifyWebhook(raw, headers)).rejects.toThrow(/bad signature/);
  });

  it("rejects a live (non-sandbox) event", async () => {
    const { raw, headers } = signed({ ...release, livemode: true });
    await expect(sandboxClient.verifyWebhook(raw, headers)).rejects.toThrow(/not a sandbox event/);
  });

  it("acknowledges events that do not change order state", async () => {
    const { raw, headers } = signed({ ...release, event: "goods.dispatched" });
    await expect(sandboxClient.verifyWebhook(raw, headers)).rejects.toBeInstanceOf(ArafIgnoredEvent);
  });

  it("rejects a request with no signature header", async () => {
    const { raw } = signed(release);
    await expect(sandboxClient.verifyWebhook(raw, new Headers())).rejects.toThrow(/bad signature/);
  });
});

describe("ARAF sandbox checkout session creation", () => {
  const input = {
    sessionId: "local-session-id",
    orderNumber: "DD-TEST-1",
    amountMinor: 450000,
    currency: "NGN",
    customer: { name: "Ada Lovelace", email: "ada@example.com", phone: "+2348030000001", bvn: "22200000001" },
    items: [{
      name: "Family Breakfast Bundle",
      quantity: 1,
      unitPriceMinor: 450000,
      sku: "DD-FAM-1",
      category: "bundles",
      vendorReference: "SELF",
    }],
    returnUrl: "https://dear-daily-demo.vercel.app/checkout/confirmation?order=DD-TEST-1",
    cancelUrl: "https://dear-daily-demo.vercel.app/checkout/payment?order=DD-TEST-1",
  };

  it("sends the documented session payload and returns ARAF's hosted checkout URL", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      session_id: "cs_test_123456",
      application_reference: "ARAF-2026-000123",
      checkout_url: "https://pay.araf.ng/c/cs_test_123456",
      expires_at: "2026-12-15T12:00:00.000Z",
    }), { status: 201 }));

    await expect(sandboxClient.createSession(input)).resolves.toEqual({
      externalSessionId: "ARAF-2026-000123",
      checkoutUrl: "https://pay.araf.ng/c/cs_test_123456",
      expiresAt: "2026-12-15T12:00:00.000Z",
    });

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://pay-with-araf.onrender.com/api/v1/checkout/sessions");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer sk_test_unit");
    expect(new Headers(init.headers).get("idempotency-key")).toMatch(/^order-DD-TEST-1-/);
    expect(JSON.parse(String(init.body))).toEqual({
      merchant_order_reference: "DD-TEST-1",
      currency: "NGN",
      amount: 450000,
      items: [{
        sku: "DD-FAM-1",
        name: "Family Breakfast Bundle",
        quantity: 1,
        unit_amount: 450000,
        category: "bundles",
        vendor_reference: "SELF",
      }],
      customer: {
        email: "ada@example.com",
        phone: "+2348030000001",
        bvn: "22200000001",
        first_name: "Ada",
        last_name: "Lovelace",
      },
      return_url: input.returnUrl,
      cancel_url: input.cancelUrl,
    });
  });

  it("refuses a total that does not equal the sum of item amounts", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    await expect(sandboxClient.createSession({ ...input, amountMinor: input.amountMinor + 500 }))
      .rejects.toThrow(/cart total must exactly equal/i);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("includes ARAF's correlation ID in safe diagnostic errors", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      error: {
        code: "RETURN_URL_NOT_APPROVED",
        correlation_id: "corr-demo-123",
      },
    }), { status: 422 }));

    await expect(sandboxClient.createSession(input))
      .rejects.toThrow(/RETURN_URL_NOT_APPROVED.*correlation_id=corr-demo-123/);
  });

  it("accepts only published synthetic sandbox BVNs", () => {
    expect(isArafSandboxTestBvn("22200000001")).toBe(true);
    expect(isArafSandboxTestBvn("22200000099")).toBe(true);
    expect(isArafSandboxTestBvn("12345678901")).toBe(false);
    expect(isArafSandboxTestBvn("22200000007")).toBe(false);
  });
});
