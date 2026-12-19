/**
 * Demo switch: ARAF_CHECKOUT_BASE_URL sends the customer to this Pay with ARAF checkout site instead of the site in
 * the checkout_url Pay with ARAF returned (an older Pay with ARAF API may name another site). Only the site changes:
 * the /c/<session> path Pay with ARAF returned is kept, and the switch is used only for an https:// address.
 * Unset (or anything unexpected): the checkout_url exactly as Pay with ARAF gave it.
 */
export function arafCheckoutUrl(checkoutUrl: string): string {
  const override = process.env.ARAF_CHECKOUT_BASE_URL?.trim();
  if (!override) return checkoutUrl;
  try {
    const from = new URL(checkoutUrl);
    const to = new URL(override);
    if (to.protocol !== "https:" || !/^\/c\/[A-Za-z0-9_-]{6,80}\/?$/.test(from.pathname)) return checkoutUrl;
    return `${to.origin}${from.pathname}${from.search}`;
  } catch {
    return checkoutUrl;
  }
}
