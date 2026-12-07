import { describe, it, expect } from "vitest";
import { redact } from "@/lib/redact";

describe("redact", () => {
  it("removes card, identity, credential and contact fields at any depth", () => {
    const out = redact({
      event: "charge.success",
      data: {
        amount: 280000,
        authorization: { last4: "4081", bin: "408408", card_type: "visa" },
        customer: { email: "a@b.c", phone: "0803", customer_code: "CUS_x" },
        metadata: { bvn: "22222222222", nin: "1234", pin: "1234", cvv: "123", password: "x", token: "abc" },
        account_number: "0123456789",
      },
    });
    expect(out.data.amount).toBe(280000);
    expect(out.data.authorization).toBe("[redacted]");
    expect(out.data.customer).toEqual({ email: "[redacted]", phone: "[redacted]", customer_code: "[redacted]" });
    expect(Object.values(out.data.metadata).every((v) => v === "[redacted]")).toBe(true);
    expect(out.data.account_number).toBe("[redacted]");
    expect(JSON.stringify(out)).not.toMatch(/4081|22222222222|0123456789|a@b\.c/);
  });
  it("truncates very long strings and arrays", () => {
    expect((redact("x".repeat(5000)) as string).length).toBeLessThanOrEqual(2001);
    expect((redact(Array.from({ length: 200 }, (_, i) => i)) as number[]).length).toBe(50);
  });
});
