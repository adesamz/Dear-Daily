import { describe, it, expect } from "vitest";
import { arafCheckoutView } from "@/lib/payments/araf/customer-status";

const future = new Date(Date.now() + 3600_000).toISOString();
const past = new Date(Date.now() - 3600_000).toISOString();
const base = { checkout_url: "https://pay-with-araf.onrender.com/c/cs_test_abc", expires_at: future };

describe("Pay with ARAF customer status", () => {
  it("returns null when no session exists", () => {
    expect(arafCheckoutView(null)).toBeNull();
  });

  it("shows pending checkout with a link and financing not yet connected", () => {
    const view = arafCheckoutView({ ...base, checkout_status: "pending", financing_status: "not_started" });
    expect(view?.checkoutLabel).toBe("Checkout waiting for you to continue");
    expect(view?.financingLabel).toBe("Financing not yet connected");
    expect(view?.checkoutUrl).toBe(base.checkout_url);
  });

  it("reports an expired session once its expiry has passed", () => {
    const view = arafCheckoutView({ ...base, expires_at: past, checkout_status: "pending", financing_status: "not_started" });
    expect(view?.checkoutLabel).toBe("Checkout expired");
    expect(view?.checkoutUrl).toBeNull();
  });

  it("shows cancelled and failed without a continue link", () => {
    expect(arafCheckoutView({ ...base, checkout_status: "cancelled", financing_status: "not_started" })).toMatchObject({ checkoutLabel: "Checkout cancelled", checkoutUrl: null });
    expect(arafCheckoutView({ ...base, checkout_status: "failed", financing_status: "not_started" })).toMatchObject({ checkoutLabel: "Checkout did not complete", checkoutUrl: null });
  });

  it("never labels a state as approved, confirmed, paid or booked", () => {
    const states = ["initiated", "pending", "in_progress", "completed", "cancelled", "expired", "failed"];
    const financing = ["not_started", "pending", "approved", "booked", "declined"];
    for (const checkout_status of states) {
      for (const financing_status of financing) {
        const view = arafCheckoutView({ ...base, checkout_status, financing_status })!;
        const labels = `${view.checkoutLabel} | ${view.financingLabel}`;
        expect(labels).not.toMatch(/approved|confirmed|\bpaid\b|booked|success|settled|vendor/i);
        expect(view.paymentLabel).toBe("Not yet confirmed by Dear & Daily");
      }
    }
  });

  it("returning from Pay with ARAF is stated as not confirming payment", () => {
    const view = arafCheckoutView({ ...base, checkout_status: "completed", financing_status: "approved" })!;
    expect(view.checkoutLabel).toMatch(/awaiting Dear & Daily confirmation/);
    expect(view.notice).toMatch(/does not confirm your payment/);
  });
});

