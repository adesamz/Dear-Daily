"use server";

import { z } from "zod";
import {
  addToCart,
  getCart,
  removeCartItem,
  setCartCoupon,
  toggleSaveForLater,
  updateCartItem,
  describeError,
  type CartView,
} from "@/lib/cart";
import { enforceRateLimit, RateLimitError } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";

const uuid = z.string().uuid();
const addSchema = z.object({
  variantId: uuid,
  quantity: z.number().int().min(1).max(99),
  options: z
    .object({ selections: z.array(z.object({ variant_id: uuid, quantity: z.number().int().min(1).max(20) })).max(20).optional() })
    .optional(),
});

export type CartActionResult = { ok: true; cart: CartView } | { ok: false; error: string; cart?: CartView };

async function run(fn: () => Promise<void>): Promise<CartActionResult> {
  try {
    await enforceRateLimit("cart", 60, 60_000);
    await fn();
    return { ok: true, cart: await getCart() };
  } catch (e) {
    if (e instanceof RateLimitError) return { ok: false, error: e.message };
    logger.warn("cart.action_failed", { error: (e as Error).message });
    return { ok: false, error: "Something went wrong updating your cart. Please try again.", cart: await getCart().catch(() => undefined) };
  }
}

export async function getCartAction(): Promise<CartView> {
  return getCart();
}

export async function addToCartAction(input: z.input<typeof addSchema>): Promise<CartActionResult> {
  const parsed = addSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please check your selection." };
  const result = await run(() => addToCart(parsed.data));
  if (result.ok) {
    const err = result.cart.quote?.errors.find((e) => e.variant_id === parsed.data.variantId);
    if (err) return { ok: false, error: describeError(err.code), cart: result.cart };
  }
  return result;
}

export async function updateCartItemAction(itemId: string, quantity: number): Promise<CartActionResult> {
  if (!uuid.safeParse(itemId).success || !Number.isInteger(quantity) || quantity < 0 || quantity > 999) return { ok: false, error: "Invalid quantity." };
  return run(() => updateCartItem(itemId, quantity));
}

export async function removeCartItemAction(itemId: string): Promise<CartActionResult> {
  if (!uuid.safeParse(itemId).success) return { ok: false, error: "Invalid item." };
  return run(() => removeCartItem(itemId));
}

export async function saveForLaterAction(itemId: string): Promise<CartActionResult> {
  if (!uuid.safeParse(itemId).success) return { ok: false, error: "Invalid item." };
  return run(() => toggleSaveForLater(itemId));
}

export async function applyCouponAction(code: string | null): Promise<CartActionResult> {
  if (code !== null && !/^[A-Za-z0-9_-]{3,32}$/.test(code.trim())) return { ok: false, error: "That code isn't valid." };
  try {
    await enforceRateLimit("coupon", 12, 60_000);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const result = await run(() => setCartCoupon(code));
  if (result.ok && code && result.cart.quote?.coupon && !result.cart.quote.coupon.valid) {
    return { ok: false, error: describeError(result.cart.quote.coupon.error ?? "COUPON_NOT_FOUND"), cart: result.cart };
  }
  return result;
}
