import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";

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
  it("accepts a correctly signed release only after the partner API confirms it", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      status: "AUTHORIZED",
      release_authorized: true,
      application_reference: "ARAF-2026-000002",
      merchant_order_reference: "DD-TEST-1",
      payment_reference: "VPAY-000009",
      payment_status: "CONFIRMED",
      vendor_payment_amount: 45000000,
      currency: "NGN",
      simulated: true,
      livemode: false,
    }), { status: 200 }));
    const { raw, headers } = signed({
      ...release,
      data: {
        ...release.data,
        merchant_order_reference: "DD-TEST-1",
        payment_reference: "VPAY-000009",
      },
    });
    const evt = await sandboxClient.verifyWebhook(raw, headers);
    expect(evt.eventId).toBe("evt_test_1");
    expect(evt.externalSessionId).toBe("ARAF-2026-000002");
    expect(evt.status).toBe("settled");
    expect(evt.settlement).toEqual({ reference: "VPAY-000009", amountMinor: 45000000, currency: "NGN" });
    expect(fetch).toHaveBeenCalledWith(
      "https://pay-with-araf.onrender.com/api/v1/releases/REL-000009",
      expect.objectContaining({ method: "GET", cache: "no-store" }),
    );
  });

  it("refuses a signed release event when the authoritative release is suspended", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      status: "SUSPENDED",
      release_authorized: false,
      application_reference: "ARAF-2026-000002",
      merchant_order_reference: "DD-TEST-1",
      payment_reference: "VPAY-000009",
      payment_status: "CONFIRMED",
      vendor_payment_amount: 45000000,
      currency: "NGN",
      simulated: true,
    }), { status: 200 }));
    const { raw, headers } = signed(release);
    await expect(sandboxClient.verifyWebhook(raw, headers)).rejects.toThrow(/authoritative sandbox release record/);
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

  it("records application.submitted as Submitted (an open application, not an approval)", async () => {
    const { raw, headers } = signed({
      event_id: "evt_test_submitted",
      event: "application.submitted",
      created_at: "2026-12-18T10:00:00.000Z",
      livemode: false,
      data: { application_reference: "ARAF-2026-000003", merchant_order_reference: "DD-TEST-3", status: "SUBMITTED" },
    });
    const evt = await sandboxClient.verifyWebhook(raw, headers);
    expect(evt.status).toBe("submitted");
    expect(evt.externalSessionId).toBe("ARAF-2026-000003");
    expect(evt.settlement).toBeUndefined();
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
    customer: { name: "Ada Lovelace", email: "ada@example.com", phone: "+2348030000001" },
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
    const payload = JSON.parse(String(init.body));
    expect(payload.customer).not.toHaveProperty("bvn");
    expect(payload).toEqual({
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
        first_name: "Ada",
        last_name: "Lovelace",
      },
      return_url: input.returnUrl,
      cancel_url: input.cancelUrl,
    });
  });

  it("binds the checkout to the signed-in Dear & Daily customer with customer_reference", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      session_id: "cs_test_654321",
      application_reference: "ARAF-2026-000124",
      checkout_url: "https://pay.araf.ng/c/cs_test_654321",
      expires_at: "2026-12-15T12:00:00.000Z",
    }), { status: 201 }));
    const ref = createHash("sha256").update("dd-customer:" + "11111111-2222-4333-8444-555555555555").digest("hex");
    await sandboxClient.createSession({ ...input, customerReference: ref });
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    const payload = JSON.parse(String(init.body));
    expect(payload.customer_reference).toBe(ref);
    expect(payload.customer_reference).toMatch(/^[a-f0-9]{64}$/);
    expect(String(init.body)).not.toContain("11111111-2222-4333-8444-555555555555");
  });

  it("retries transient DNS EBUSY errors using the same idempotency key", async () => {
    const success = () => new Response(JSON.stringify({
      session_id: "cs_test_retry",
      application_reference: "ARAF-2026-000124",
      checkout_url: "https://pay.araf.ng/c/cs_test_retry",
      expires_at: "2026-12-15T12:00:00.000Z",
    }), { status: 201 });
    const busyCause = Object.assign(new Error("getaddrinfo EBUSY api.sandbox.araf.ng"), { code: "EBUSY" });
    const fetch = vi.spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new TypeError("fetch failed", { cause: busyCause }))
      .mockResolvedValueOnce(success());

    await expect(sandboxClient.createSession(input)).resolves.toMatchObject({
      externalSessionId: "ARAF-2026-000124",
      checkoutUrl: "https://pay.araf.ng/c/cs_test_retry",
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    const first = fetch.mock.calls[0] as unknown as [string, RequestInit];
    const second = fetch.mock.calls[1] as unknown as [string, RequestInit];
    expect(new Headers(first[1].headers).get("idempotency-key"))
      .toBe(new Headers(second[1].headers).get("idempotency-key"));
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

});
