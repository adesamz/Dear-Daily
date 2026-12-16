import { describe, it, expect } from "vitest";
import { arafEligibility, arafIneligibilityMessage, ARAF_ADJUSTMENTS_CONTRACT_SUPPORTED } from "@/lib/payments/araf/eligibility";

const base = { itemsTotalMinor: 500000, deliveryFeeMinor: 0, taxMinor: 0, discountMinor: 0, totalMinor: 500000 };

describe("Pay with ARAF eligibility", () => {
  it("adjustments are disabled by default", () => {
    expect(ARAF_ADJUSTMENTS_CONTRACT_SUPPORTED).toBe(false);
  });

  it("accepts an order whose total is exactly the item sum", () => {
    expect(arafEligibility(base)).toEqual({ eligible: true });
  });

  it("refuses a delivery fee even when the total includes it", () => {
    expect(arafEligibility({ ...base, deliveryFeeMinor: 150000, totalMinor: 650000 })).toEqual({ eligible: false, reasons: ["delivery_fee"] });
  });

  it("refuses tax and discounts", () => {
    expect(arafEligibility({ ...base, taxMinor: 37500, totalMinor: 537500 })).toEqual({ eligible: false, reasons: ["tax"] });
    expect(arafEligibility({ ...base, discountMinor: 50000, totalMinor: 450000 })).toEqual({ eligible: false, reasons: ["discount"] });
  });

  it("reports every reason for a combined order", () => {
    const result = arafEligibility({ itemsTotalMinor: 500000, deliveryFeeMinor: 150000, taxMinor: 37500, discountMinor: 20000, totalMinor: 667500 });
    expect(result).toEqual({ eligible: false, reasons: ["delivery_fee", "tax", "discount"] });
  });

  it("refuses any total that does not equal the items", () => {
    expect(arafEligibility({ ...base, totalMinor: 499999 })).toEqual({ eligible: false, reasons: ["total_mismatch"] });
  });

  it("the internal adjustment model validates sums when explicitly enabled, but is never used by default", () => {
    const withFee = { ...base, deliveryFeeMinor: 150000, totalMinor: 650000 };
    expect(arafEligibility(withFee, { adjustmentsSupported: true })).toEqual({ eligible: true });
    expect(arafEligibility({ ...withFee, totalMinor: 640000 }, { adjustmentsSupported: true })).toEqual({ eligible: false, reasons: ["total_mismatch"] });
  });

  it("the customer message names each reason and points to another method", () => {
    const message = arafIneligibilityMessage(["delivery_fee", "discount"]);
    expect(message).toContain("a delivery fee and a discount or coupon");
    expect(message).toContain("Choose another payment method");
    expect(arafIneligibilityMessage(["tax"])).toContain("includes tax.");
  });
});
