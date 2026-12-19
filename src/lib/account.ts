import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { latestArafStatus } from "@/lib/payments/araf/tracker";

export type OrderRow = {
  id: string; order_number: string; placed_at: string; total_minor: number; payment_status: string; fulfilment_status: string;
  fulfilment_method: string; payment_method: string; tracking_token: string; delivery_date: string | null;
  order_items: { product_id: string | null; product_name: string; variant_name: string; quantity: number; line_total_minor: number; image_url: string | null }[];
  /** Pay with ARAF status of a Pay with ARAF order (null otherwise). */
  araf_status?: string | null;
};

export async function myOrders(limit = 50) {
  const viewer = await requireUser("/account/orders");
  const sb = await createClient();
  const { data } = await sb
    .from("orders")
    .select("id, order_number, placed_at, total_minor, payment_status, fulfilment_status, fulfilment_method, payment_method, tracking_token, delivery_date, order_items(product_id, product_name, variant_name, quantity, line_total_minor, image_url)")
    .eq("user_id", viewer.id)
    .order("placed_at", { ascending: false })
    .limit(limit);
  const orders = (data ?? []) as OrderRow[];
  // Pay with ARAF stage for this customer's own Pay with ARAF orders (the order IDs come from the RLS-scoped query
  // above). Sessions are staff-only under RLS, so they are read with the admin client — status only.
  const arafIds = orders.filter((o) => o.payment_method === "araf").map((o) => o.id);
  if (arafIds.length) {
    try {
      const { data: sessions } = await createAdminClient()
        .from("araf_checkout_sessions")
        .select("order_id, status, created_at")
        .in("order_id", arafIds);
      const byOrder = new Map<string, { status: string; created_at: string }[]>();
      for (const s of (sessions ?? []) as { order_id: string; status: string; created_at: string }[]) {
        byOrder.set(s.order_id, [...(byOrder.get(s.order_id) ?? []), s]);
      }
      for (const o of orders) if (byOrder.has(o.id)) o.araf_status = latestArafStatus(byOrder.get(o.id));
    } catch {
      // The list still shows without the Pay with ARAF stage.
    }
  }
  return { viewer, orders };
}
