import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Customer-facing view of a Pay with ARAF checkout, built only from our own server-side records.
 * It never states that financing is approved, that vendor payment is confirmed, or that the order is paid:
 * only verified settlement (see payments/service.ts) confirms payment.
 */
export type ArafCheckoutView = {
  checkoutLabel: string;
  financingLabel: string;
  paymentLabel: string;
  checkoutUrl: string | null;
  notice: string;
};

type SessionRow = {
  checkout_status: string;
  financing_status: string;
  checkout_url: string | null;
  expires_at: string | null;
};

export async function loadArafCheckoutRow(orderId: string): Promise<SessionRow | null> {
  const { data } = await createAdminClient()
    .from("araf_checkout_sessions")
    .select("checkout_status, financing_status, checkout_url, expires_at")
    .eq("order_id", orderId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as SessionRow | null) ?? null;
}

export function arafCheckoutView(row: SessionRow | null, now = Date.now()): ArafCheckoutView | null {
  if (!row) return null;
  const expired = row.expires_at !== null && new Date(row.expires_at).getTime() <= now && ["initiated", "pending", "in_progress"].includes(row.checkout_status);
  const checkoutLabel = expired ? "Checkout expired" : CHECKOUT_LABELS[row.checkout_status] ?? "Checkout status unavailable";
  const open = !expired && (row.checkout_status === "pending" || row.checkout_status === "in_progress");
  return {
    checkoutLabel,
    financingLabel: FINANCING_LABELS[row.financing_status] ?? "Financing not yet connected",
    // Dear & Daily's own payment status is the only authority. Pay with ARAF never sets it.
    paymentLabel: "Not yet confirmed by Dear & Daily",
    checkoutUrl: open ? row.checkout_url : null,
    notice: "Returning from Pay with ARAF does not confirm your payment. Your order is confirmed only after Dear & Daily verifies payment settlement.",
  };
}

const CHECKOUT_LABELS: Record<string, string> = {
  initiated: "Pay with ARAF checkout started",
  pending: "Checkout waiting for you to continue",
  in_progress: "Checkout in progress",
  completed: "Returned from Pay with ARAF; awaiting Dear & Daily confirmation",
  cancelled: "Checkout cancelled",
  expired: "Checkout expired",
  failed: "Checkout did not complete",
};

const FINANCING_LABELS: Record<string, string> = {
  not_started: "Financing not yet connected",
  pending: "Pay with ARAF is reviewing the request",
  approved: "Pay with ARAF reported an update; this is not a payment",
  booked: "Pay with ARAF reported an update; this is not a payment",
  declined: "Pay with ARAF did not approve financing",
};
