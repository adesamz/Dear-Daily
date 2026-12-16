import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";

const { testEnv } = vi.hoisted(() => ({
  testEnv: {
    APP_ENV: "development",
    PAYMENT_ENVIRONMENT: "test",
    ARAF_BASE_URL: "https://araf-sandbox.example.test/api/v1",
    ARAF_SECRET_KEY: "sk_test_unit_test_only_not_real",
    ARAF_WEBHOOK_SECRET: "whsec_unit_test_only_not_real",
    ARAF_VENDOR_REFERENCE: "self",
    ARAF_CUSTOMER_LINKING_CONTRACT: "false" as "true" | "false",
  },
}));

vi.mock("@/lib/env", () => ({ env: () => testEnv }));

import { sandboxClient } from "@/lib/payments/araf/sandbox-client";
import { ArafUnavailableError } from "@/lib/payments/araf/types";

const REF = "c".repeat(64);
const HASH = "d".repeat(64);

const CHECKOUT = {
  sessionId: "11111111-1111-4111-8111-111111111111",
  orderNumber: "DD-1024",
  amountMinor: 250000,
  currency: "NGN",
  customer: { name: "Ada Obi", email: "ada@example.test", phone: "+2348030000001" },
  items: [{ sku: "DD-BOX-1", name: "Box", quantity: 1, unitPriceMinor: 250000, category: "groceries", vendorReference: "self" }],
  returnUrl: "https://dear-daily-demo.vercel.app/checkout/confirmation?order=DD-1024",
  cancelUrl: "https://dear-daily-demo.vercel.app/checkout/payment?order=DD-1024",
};

const created = () =>
  new Response(
    JSON.stringify({
      session_id: "cs_test_own",
      application_reference: "ARAF-2026-000099",
      checkout_url: "https://araf-sandbox.example.test/c/cs_test_own",
      expires_at: "2026-12-17T00:00:00.000Z",
      partner: { id: "partner_dd" },
    }),
    { status: 201, headers: { "content-type": "application/json" } },
  );

describe("Pay with ARAF ownership fields in the sandbox client", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(created());
    vi.stubGlobal("fetch", fetchMock);
    testEnv.ARAF_CUSTOMER_LINKING_CONTRACT = "false";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    testEnv.ARAF_CUSTOMER_LINKING_CONTRACT = "false";
  });

  const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body);

  it("sends no ownership fields by default", async () => {
    await sandboxClient.createSession(CHECKOUT);
    expect(sentBody()).not.toHaveProperty("customer_reference");
    expect(sentBody()).not.toHaveProperty("customer_link_token_hash");
  });

  it("refuses to send ownership fields while the ARAF contract is unconfirmed, and never calls ARAF", async () => {
    await expect(sandboxClient.createSession({ ...CHECKOUT, customerReference: REF, linkTokenHash: HASH })).rejects.toBeInstanceOf(ArafUnavailableError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends both ownership fields once the contract is enabled", async () => {
    testEnv.ARAF_CUSTOMER_LINKING_CONTRACT = "true";
    await sandboxClient.createSession({ ...CHECKOUT, customerReference: REF, linkTokenHash: HASH });
    expect(sentBody()).toMatchObject({ customer_reference: REF, customer_link_token_hash: HASH });
  });

  it("refuses a half-specified ownership pair", async () => {
    testEnv.ARAF_CUSTOMER_LINKING_CONTRACT = "true";
    await expect(sandboxClient.createSession({ ...CHECKOUT, customerReference: REF })).rejects.toThrow(/must be sent together/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not resume a duplicate ARAF session for a linked checkout (its token hash would not match)", async () => {
    testEnv.ARAF_CUSTOMER_LINKING_CONTRACT = "true";
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: "DUPLICATE_CHECKOUT", details: { session_id: "cs_other" } } }), { status: 409 }),
    );
    await expect(sandboxClient.createSession({ ...CHECKOUT, customerReference: REF, linkTokenHash: HASH })).rejects.toThrow(/already open/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
