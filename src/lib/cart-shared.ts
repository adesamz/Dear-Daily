/** Client-safe cart types and messages (cart.ts itself is server-only). */
export type CartItemInput = {
  variantId: string;
  quantity: number;
  options?: { selections?: { variant_id: string; quantity: number }[] };
};

export type QuoteLine = {
  variant_id: string;
  product_id: string;
  product_name: string;
  product_slug: string;
  variant_name: string;
  sku: string;
  image_url: string | null;
  unit_price_minor: number;
  compare_at_price_minor: number | null;
  quantity: number;
  line_total_minor: number;
  options: CartItemInput["options"];
  araf_eligible: boolean;
  category_id: string | null;
};

export type QuoteError = { code: string; variant_id?: string; available?: number; min?: number; max?: number; required?: number; min_order_minor?: number };

export type Quote = {
  currency: "NGN";
  lines: QuoteLine[];
  errors: QuoteError[];
  coupon: null | { code: string; valid: boolean; error: string | null; discount_minor: number; free_delivery: boolean; description: string | null };
  subtotal_minor: number;
  discount_minor: number;
  delivery_fee_minor: number | null;
  tax_minor: number;
  tax_included_minor: number;
  tax_label: string | null;
  total_minor: number;
  free_delivery_threshold_minor: number | null;
  free_delivery_remaining_minor: number | null;
  requires_cold_chain: boolean;
};

export type CartView = {
  id: string | null;
  items: { id: string; variant_id: string; quantity: number; options: CartItemInput["options"]; saved_for_later: boolean; product_name?: string; variant_name?: string }[];
  saved: { id: string; variant_id: string; quantity: number; options: CartItemInput["options"]; product_name?: string; variant_name?: string }[];
  coupon_code: string | null;
  quote: Quote | null;
  count: number;
};

export const ERROR_MESSAGES: Record<string, string> = {
  EMPTY_CART: "Your cart is empty.",
  UNAVAILABLE: "This item is no longer available.",
  INVALID_QUANTITY: "Please choose a valid quantity.",
  BELOW_MIN_QTY: "This item has a minimum order quantity.",
  ABOVE_MAX_QTY: "This item has a maximum order quantity.",
  INSUFFICIENT_STOCK: "We don't have enough of this item right now.",
  BUNDLE_SELECTION_INVALID: "Please complete your bundle selection.",
  ZONE_UNAVAILABLE: "We don't currently deliver to that area.",
  COLD_CHAIN_UNAVAILABLE: "Chilled items can't be delivered to this area yet.",
  BELOW_ZONE_MINIMUM: "Your order is below the minimum for this delivery area.",
  PICKUP_UNAVAILABLE: "That pickup location isn't available.",
  COUPON_NOT_FOUND: "That code isn't valid.",
  COUPON_NOT_STARTED: "That code isn't active yet.",
  COUPON_EXPIRED: "That code has expired.",
  COUPON_EXHAUSTED: "That code has reached its usage limit.",
  COUPON_LIMIT_REACHED: "You've already used this code.",
  COUPON_FIRST_ORDER_ONLY: "This code is for first orders only.",
  COUPON_REQUIRES_EMAIL: "Enter your email at checkout to use this code.",
  COUPON_NOT_APPLICABLE: "This code doesn't apply to the items in your cart.",
  COUPON_MIN_SPEND: "Your cart doesn't meet the minimum spend for this code.",
};

export function describeError(code: string) {
  return ERROR_MESSAGES[code] ?? "Something needs your attention.";
}
