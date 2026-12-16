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
    checkoutUrl: open ? row.checkout_url : null,
    notice: "Your order is confirmed only after Dear & Daily verifies payment settlement. Checkout progress or a financing update does not confirm payment.",
  };
}

const CHECKOUT_LABELS: Record<string, string> = {
  initiated: "Pay with ARAF checkout initiated",
  pending: "Checkout pending",
  in_progress: "Checkout in progress",
  completed: "Checkout completed, awaiting confirmation",
  cancelled: "Checkout cancelled",
  expired: "Checkout expired",
  failed: "Checkout failed",
};

const FINANCING_LABELS: Record<string, string> = {
  not_started: "Financing not yet connected",
  pending: "Financing under review by Pay with ARAF",
  approved: "Financing update reported by Pay with ARAF",
  booked: "Financing update reported by Pay with ARAF",
  declined: "Financing declined by Pay with ARAF",
};
