import { describe, it, expect } from "vitest";
import {
  arafCustomerReference,
  arafAccessDecision,
  linkTokenHash,
  newLinkToken,
  SIGN_IN_FOR_ARAF_MESSAGE,
  ARAF_NOT_ENABLED_MESSAGE,
  arafOwnershipRequired,
} from "@/lib/payments/araf/customer-link";
import { webhookBindingMismatch } from "@/lib/payments/araf/binding";

const SECRET = "unit-test-customer-ref-secret-0000000000";

describe("customer reference", () => {
  it("is a 64-character hex value", () => {
    expect(arafCustomerReference("user-a", "sandbox", SECRET)).toMatch(/^[a-f0-9]{64}$/);
  });

  it("is stable for the same customer and environment", () => {
    expect(arafCustomerReference("user-a", "sandbox", SECRET)).toBe(arafCustomerReference("user-a", "sandbox", SECRET));
  });

  it("differs between customers, so Mr A and Mr B never share a reference", () => {
    expect(arafCustomerReference("user-a", "sandbox", SECRET)).not.toBe(arafCustomerReference("user-b", "sandbox", SECRET));
  });

  it("differs between environments, so a sandbox link never works in production", () => {
    expect(arafCustomerReference("user-a", "sandbox", SECRET)).not.toBe(arafCustomerReference("user-a", "production", SECRET));
  });

  it("depends on the server secret", () => {
    expect(arafCustomerReference("user-a", "sandbox", SECRET)).not.toBe(arafCustomerReference("user-a", "sandbox", SECRET + "x"));
  });

  it("never contains the email or phone it is derived from", () => {
    const ref = arafCustomerReference("user-a", "sandbox", SECRET);
    expect(ref).not.toContain("@");
    expect(ref).not.toMatch(/\d{10,}/);
  });

  it("refuses to run without a secret or a customer", () => {
    expect(() => arafCustomerReference("user-a", "sandbox", "")).toThrow(/ARAF_CUSTOMER_REF_SECRET/);
    expect(() => arafCustomerReference("", "sandbox", SECRET)).toThrow(/signed-in customer/);
  });
});

describe("link tokens", () => {
  it("are 256-bit random values and are unique", () => {
    const a = newLinkToken();
    const b = newLinkToken();
    expect(a.token.length).toBeGreaterThanOrEqual(43);
    expect(a.token).not.toBe(b.token);
  });

  it("produce a hash that matches the token and reveals nothing else", () => {
    const { token, hash } = newLinkToken();
    expect(hash).toBe(linkTokenHash(token));
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain(token);
  });
});

describe("Pay with ARAF ownership requirement", () => {
  it("does not require ownership fields (or the HMAC secret) in the local simulator when linking is off", () => {
    expect(arafOwnershipRequired("simulator", false)).toBe(false);
  });

  it("requires ownership fields whenever linking is enabled, even in the simulator", () => {
    expect(arafOwnershipRequired("simulator", true)).toBe(true);
  });

  it("requires ownership fields in sandbox and live checkout", () => {
    expect(arafOwnershipRequired("sandbox", false)).toBe(true);
    expect(arafOwnershipRequired("live", false)).toBe(true);
  });
});

describe("Pay with ARAF access", () => {
  const base = { provider: "araf", linkingEnabled: true, sandbox: true };

  it("allows a signed-in order owner on the simulator without customer linking", () => {
    expect(arafAccessDecision({ provider: "araf", signedIn: true, linkingEnabled: false, sandbox: false })).toEqual({ allowed: true });
  });

  it("never allows a guest to use Pay with ARAF, and says why", () => {
    expect(arafAccessDecision({ ...base, signedIn: false })).toEqual({ allowed: false, message: SIGN_IN_FOR_ARAF_MESSAGE });
  });

  it("refuses in sandbox until ARAF has confirmed the customer-reference contract", () => {
    expect(arafAccessDecision({ ...base, signedIn: true, linkingEnabled: false })).toEqual({ allowed: false, message: ARAF_NOT_ENABLED_MESSAGE });
  });

  it("allows a signed-in customer once linking is enabled", () => {
    expect(arafAccessDecision({ ...base, signedIn: true })).toEqual({ allowed: true });
  });

  it("does not affect other payment methods", () => {
    expect(arafAccessDecision({ provider: "paystack", signedIn: false, linkingEnabled: false, sandbox: true })).toEqual({ allowed: true });
  });
});

describe("webhook binding", () => {
  const session = { partnerId: "partner_dd", environment: "sandbox", orderNumber: "DD-1024" };
  const event = { partnerId: "partner_dd", livemode: false, merchantOrderReference: "DD-1024" };

  it("accepts an event for the session's own partner, environment and order", () => {
    expect(webhookBindingMismatch(session, event)).toBeNull();
  });

  it("rejects an event from another partner", () => {
    expect(webhookBindingMismatch(session, { ...event, partnerId: "partner_other" })).toBe("partner");
  });

  it("rejects a live-mode event for a sandbox session, and a sandbox session outside sandbox", () => {
    expect(webhookBindingMismatch(session, { ...event, livemode: true })).toBe("environment");
    expect(webhookBindingMismatch({ ...session, environment: "production" }, event)).toBe("environment");
  });

  it("rejects an event for a different merchant order (order-to-webhook mismatch)", () => {
    expect(webhookBindingMismatch(session, { ...event, merchantOrderReference: "DD-9999" })).toBe("merchant_order_reference");
    expect(webhookBindingMismatch(session, { ...event, merchantOrderReference: null })).toBe("merchant_order_reference");
  });

  it("rejects a session that is missing its partner or order", () => {
    expect(webhookBindingMismatch({ ...session, partnerId: null }, event)).toBe("partner");
    expect(webhookBindingMismatch({ ...session, orderNumber: null }, event)).toBe("missing_order");
  });
});
