/**
 * A verified ARAF webhook may update only the checkout session and order it belongs to. The signature proves the
 * event came from ARAF; this check proves it is about this partner, this environment and this order.
 * Returns the first mismatch, or null when the event is bound correctly.
 */
export function webhookBindingMismatch(
  session: { partnerId: string | null; environment: string; orderNumber: string | null },
  event: { partnerId?: string; livemode?: boolean; merchantOrderReference?: string | null },
): "partner" | "environment" | "merchant_order_reference" | "missing_order" | null {
  if (!session.partnerId || event.partnerId !== session.partnerId) return "partner";
  // Fail closed: the event must state livemode=false explicitly.
  if (session.environment !== "sandbox" || event.livemode !== false) return "environment";
  if (!session.orderNumber) return "missing_order";
  if (!event.merchantOrderReference || event.merchantOrderReference !== session.orderNumber) return "merchant_order_reference";
  return null;
}
