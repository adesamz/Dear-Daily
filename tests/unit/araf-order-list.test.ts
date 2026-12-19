import { afterEach, describe, expect, it, vi } from "vitest";
import { arafListLabel, latestArafStatus } from "@/lib/payments/araf/tracker";
import { arafCheckoutUrl } from "@/lib/payments/araf/checkout-url";

describe("Pay with ARAF stage in order lists", () => {
  it("says the order is awaiting Pay with ARAF until a decision, then shows the result", () => {
    expect(arafListLabel("application_pending")).toEqual({ label: "Awaiting Pay with ARAF · Submitted", tone: "warning" });
    expect(arafListLabel("under_review")?.label).toBe("Awaiting Pay with ARAF · Yet to be approved");
    expect(arafListLabel("settled")).toEqual({ label: "Pay with ARAF · Approved", tone: "sage" });
    expect(arafListLabel("declined")).toEqual({ label: "Pay with ARAF · Rejected", tone: "danger" });
    expect(arafListLabel("expired")?.label).toBe("Pay with ARAF · Failed");
    expect(arafListLabel("initiated")).toBeNull();
    expect(arafListLabel(null)).toBeNull();
  });

  it("uses the newest session Pay with ARAF created, ignoring unfinished attempts", () => {
    expect(
      latestArafStatus([
        { status: "application_pending", created_at: "2026-12-19T14:16:00Z" },
        { status: "initiated", created_at: "2026-12-19T15:45:00Z" },
        { status: "under_review", created_at: "2026-12-19T14:20:00Z" },
      ]),
    ).toBe("under_review");
    expect(latestArafStatus([{ status: "initiated", created_at: "2026-12-19T15:45:00Z" }])).toBeNull();
    expect(latestArafStatus(undefined)).toBeNull();
  });
});

describe("Pay with ARAF checkout address switch", () => {
  afterEach(() => vi.unstubAllEnvs());
  const given = "https://pay.araf.ng/c/cs_7Hq2Lm9Xp4";

  it("keeps Pay with ARAF's address when the switch is not set", () => {
    vi.stubEnv("ARAF_CHECKOUT_BASE_URL", "");
    expect(arafCheckoutUrl(given)).toBe(given);
  });

  it("moves only the site, keeping the checkout session path", () => {
    vi.stubEnv("ARAF_CHECKOUT_BASE_URL", "https://pay-with-araf-customer-checkout-six.vercel.app/");
    expect(arafCheckoutUrl(given)).toBe("https://pay-with-araf-customer-checkout-six.vercel.app/c/cs_7Hq2Lm9Xp4");
  });

  it("ignores a non-https switch or an unexpected checkout address", () => {
    vi.stubEnv("ARAF_CHECKOUT_BASE_URL", "http://example.test");
    expect(arafCheckoutUrl(given)).toBe(given);
    vi.stubEnv("ARAF_CHECKOUT_BASE_URL", "https://pay-with-araf-customer-checkout-six.vercel.app");
    expect(arafCheckoutUrl("https://pay.araf.ng/other/path")).toBe("https://pay.araf.ng/other/path");
    expect(arafCheckoutUrl("not a url")).toBe("not a url");
  });
});
