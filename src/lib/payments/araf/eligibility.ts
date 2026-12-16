/**
 * Pay with ARAF eligibility for a Dear & Daily order. Pure and client-safe: the checkout form and the
 * server use the same rule and the same messages.
 *
 * ARAF's checkout contract has no fee, tax or discount fields, and every item's amount must sum to the
 * session amount. An order with any adjustment is therefore refused rather than altered. The adjustment
 * model below is internal and validated; it is disabled by default and cannot be sent to ARAF.
 */

export const SIGN_IN_FOR_ARAF_MESSAGE =
  "Sign in to use Pay with ARAF. You can pay as a guest with another payment method.";

export const ARAF_NOT_ENABLED_MESSAGE = "Pay with ARAF isn't available yet. Please choose another payment method.";

/** Set true only once ARAF has confirmed in writing an official adjustment contract and the wire mapping exists. */
export const ARAF_ADJUSTMENTS_CONTRACT_SUPPORTED = false;

export type ArafCharges = {
  itemsTotalMinor: number;
  deliveryFeeMinor: number;
  taxMinor: number;
  discountMinor: number;
  totalMinor: number;
};

export type ArafIneligibleReason = "delivery_fee" | "tax" | "discount" | "total_mismatch";

export type ArafEligibility = { eligible: true } | { eligible: false; reasons: ArafIneligibleReason[] };

export function arafEligibility(
  charges: ArafCharges,
  options: { adjustmentsSupported?: boolean } = {},
): ArafEligibility {
  const adjustmentsSupported = options.adjustmentsSupported ?? ARAF_ADJUSTMENTS_CONTRACT_SUPPORTED;
  const reasons: ArafIneligibleReason[] = [];
  const adjusted = {
    delivery_fee: charges.deliveryFeeMinor > 0,
    tax: charges.taxMinor > 0,
    discount: charges.discountMinor > 0,
  };
  const expected = charges.itemsTotalMinor + charges.deliveryFeeMinor + charges.taxMinor - charges.discountMinor;
  const sums = expected === charges.totalMinor;

  if (!adjustmentsSupported) {
    if (adjusted.delivery_fee) reasons.push("delivery_fee");
    if (adjusted.tax) reasons.push("tax");
    if (adjusted.discount) reasons.push("discount");
  }
  if (!sums) reasons.push("total_mismatch");
  return reasons.length ? { eligible: false, reasons } : { eligible: true };
}

const REASON_TEXT: Record<ArafIneligibleReason, string> = {
  delivery_fee: "a delivery fee",
  tax: "tax",
  discount: "a discount or coupon",
  total_mismatch: "a total that doesn't match its items",
};

/** Customer-facing explanation. The caller shows the complete order total alongside it. */
export function arafIneligibilityMessage(reasons: ArafIneligibleReason[]): string {
  const list = [...new Set(reasons)].map((r) => REASON_TEXT[r]);
  const joined = list.length <= 1 ? list[0] : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
  return `Pay with ARAF isn't available for this order because it includes ${joined}. Choose another payment method to pay the full total.`;
}
