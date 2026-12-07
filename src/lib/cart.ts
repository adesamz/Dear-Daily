import "server-only";
import { cookies } from "next/headers";
import { randomBytes, createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { getViewer } from "@/lib/auth";

export const CART_COOKIE = "cultured_cart";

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
  items: { id: string; variant_id: string; quantity: number; options: CartItemInput["options"]; saved_for_later: boolean }[];
  saved: { id: string; variant_id: string; quantity: number; options: CartItemInput["options"]; product_name?: string; variant_name?: string }[];
  coupon_code: string | null;
  quote: Quote | null;
  count: number;
};

function optionsHash(options: CartItemInput["options"]) {
  if (!options?.selections?.length) return "";
  const norm = [...options.selections].sort((a, b) => a.variant_id.localeCompare(b.variant_id));
  return createHash("sha256").update(JSON.stringify(norm)).digest("hex").slice(0, 32);
}

async function readToken() {
  return (await cookies()).get(CART_COOKIE)?.value ?? null;
}

async function setToken(token: string) {
  (await cookies()).set(CART_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 60,
  });
}

/** Resolve (optionally create) the cart for the current visitor. Signed-in users get their user cart; a guest cart is merged into it. */
export async function resolveCart(create: boolean): Promise<string | null> {
  const db = createAdminClient();
  const viewer = await getViewer();
  const token = await readToken();

  if (viewer) {
    let { data: userCart } = await db.from("carts").select("id").eq("user_id", viewer.id).maybeSingle();
    if (!userCart && (create || token)) {
      const ins = await db.from("carts").insert({ user_id: viewer.id }).select("id").single();
      if (ins.error) throw ins.error;
      userCart = ins.data;
    }
    if (userCart && token) await mergeGuestCart(token, userCart.id);
    return userCart?.id ?? null;
  }

  if (token) {
    const { data } = await db.from("carts").select("id").eq("token", token).is("user_id", null).maybeSingle();
    if (data) return data.id;
  }
  if (!create) return null;
  const newToken = randomBytes(24).toString("base64url");
  const { data, error } = await db.from("carts").insert({ token: newToken }).select("id").single();
  if (error) throw error;
  await setToken(newToken);
  return data.id;
}

async function mergeGuestCart(token: string, userCartId: string) {
  const db = createAdminClient();
  const { data: guest } = await db.from("carts").select("id, coupon_code").eq("token", token).is("user_id", null).maybeSingle();
  if (guest) {
    const { data: items } = await db.from("cart_items").select("*").eq("cart_id", guest.id);
    for (const it of items ?? []) {
      const { data: existing } = await db
        .from("cart_items")
        .select("id, quantity")
        .eq("cart_id", userCartId)
        .eq("variant_id", it.variant_id)
        .eq("options_hash", it.options_hash)
        .eq("saved_for_later", it.saved_for_later)
        .maybeSingle();
      if (existing) {
        await db.from("cart_items").update({ quantity: Math.min(999, Math.max(existing.quantity, it.quantity)) }).eq("id", existing.id);
      } else {
        await db.from("cart_items").insert({ ...it, id: undefined, cart_id: userCartId });
      }
    }
    if (guest.coupon_code) await db.from("carts").update({ coupon_code: guest.coupon_code }).eq("id", userCartId);
    await db.from("carts").delete().eq("id", guest.id);
  }
  try {
    (await cookies()).delete(CART_COOKIE);
  } catch {
    // read-only context (server component); cookie is cleared on the next mutation
  }
}

export async function addToCart(input: CartItemInput) {
  const cartId = (await resolveCart(true))!;
  const db = createAdminClient();
  const hash = optionsHash(input.options);
  const { data: existing } = await db
    .from("cart_items")
    .select("id, quantity")
    .eq("cart_id", cartId)
    .eq("variant_id", input.variantId)
    .eq("options_hash", hash)
    .eq("saved_for_later", false)
    .maybeSingle();
  if (existing) {
    const { error } = await db.from("cart_items").update({ quantity: Math.min(999, existing.quantity + input.quantity) }).eq("id", existing.id);
    if (error) throw error;
  } else {
    const { count } = await db.from("cart_items").select("id", { count: "exact", head: true }).eq("cart_id", cartId);
    if ((count ?? 0) >= 50) throw new Error("CART_TOO_LARGE");
    const { error } = await db.from("cart_items").insert({
      cart_id: cartId,
      variant_id: input.variantId,
      quantity: input.quantity,
      options: input.options ?? {},
      options_hash: hash,
    });
    if (error) throw error;
  }
  await db.from("carts").update({ status: "open" }).eq("id", cartId);
}

async function ownedItem(itemId: string) {
  const cartId = await resolveCart(false);
  if (!cartId) throw new Error("NO_CART");
  const db = createAdminClient();
  const { data } = await db.from("cart_items").select("*").eq("id", itemId).eq("cart_id", cartId).maybeSingle();
  if (!data) throw new Error("ITEM_NOT_FOUND");
  return { db, item: data, cartId };
}

export async function updateCartItem(itemId: string, quantity: number) {
  const { db, item } = await ownedItem(itemId);
  if (quantity <= 0) {
    await db.from("cart_items").delete().eq("id", item.id);
  } else {
    await db.from("cart_items").update({ quantity: Math.min(999, quantity) }).eq("id", item.id);
  }
}

export async function removeCartItem(itemId: string) {
  const { db, item } = await ownedItem(itemId);
  await db.from("cart_items").delete().eq("id", item.id);
}

export async function toggleSaveForLater(itemId: string) {
  const { db, item, cartId } = await ownedItem(itemId);
  const target = !item.saved_for_later;
  const { data: clash } = await db
    .from("cart_items")
    .select("id, quantity")
    .eq("cart_id", cartId)
    .eq("variant_id", item.variant_id)
    .eq("options_hash", item.options_hash)
    .eq("saved_for_later", target)
    .maybeSingle();
  if (clash) {
    await db.from("cart_items").update({ quantity: Math.min(999, clash.quantity + item.quantity) }).eq("id", clash.id);
    await db.from("cart_items").delete().eq("id", item.id);
  } else {
    await db.from("cart_items").update({ saved_for_later: target }).eq("id", item.id);
  }
}

export async function setCartCoupon(code: string | null) {
  const cartId = (await resolveCart(true))!;
  await createAdminClient().from("carts").update({ coupon_code: code?.trim().toUpperCase() || null }).eq("id", cartId);
}

export async function clearCart(cartId: string) {
  const db = createAdminClient();
  await db.from("cart_items").delete().eq("cart_id", cartId).eq("saved_for_later", false);
  await db.from("carts").update({ coupon_code: null, status: "converted" }).eq("id", cartId);
}

export async function priceItems(
  items: CartItemInput[],
  coupon: string | null,
  fulfilment: Record<string, unknown> = {},
  email?: string | null,
  userId?: string | null,
): Promise<Quote> {
  const { data, error } = await createAdminClient().rpc("price_cart", {
    p_items: items.map((i) => ({ variant_id: i.variantId, quantity: i.quantity, options: i.options ?? {} })),
    p_coupon_code: coupon,
    p_fulfilment: fulfilment,
    p_email: email ?? null,
    p_user_id: userId ?? null,
  });
  if (error) throw error;
  return data as Quote;
}

export async function getCart(fulfilment: Record<string, unknown> = {}, email?: string | null): Promise<CartView> {
  const cartId = await resolveCart(false);
  if (!cartId) return { id: null, items: [], saved: [], coupon_code: null, quote: null, count: 0 };
  const db = createAdminClient();
  const [{ data: cart }, { data: rows }] = await Promise.all([
    db.from("carts").select("coupon_code").eq("id", cartId).single(),
    db
      .from("cart_items")
      .select("id, variant_id, quantity, options, saved_for_later, product_variants(name, products(name))")
      .eq("cart_id", cartId)
      .order("created_at"),
  ]);
  const all = (rows ?? []) as unknown as (CartView["items"][number] & { product_variants: { name: string; products: { name: string } } | null })[];
  const items = all.filter((r) => !r.saved_for_later);
  const saved = all
    .filter((r) => r.saved_for_later)
    .map((r) => ({ ...r, product_name: r.product_variants?.products.name, variant_name: r.product_variants?.name }));
  const viewer = await getViewer();
  const quote = items.length
    ? await priceItems(
        items.map((i) => ({ variantId: i.variant_id, quantity: i.quantity, options: i.options })),
        cart?.coupon_code ?? null,
        fulfilment,
        email ?? viewer?.email,
        viewer?.id,
      )
    : null;
  return {
    id: cartId,
    items: items.map(({ id, variant_id, quantity, options, saved_for_later }) => ({ id, variant_id, quantity, options, saved_for_later })),
    saved,
    coupon_code: cart?.coupon_code ?? null,
    quote,
    count: items.reduce((n, i) => n + i.quantity, 0),
  };
}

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
