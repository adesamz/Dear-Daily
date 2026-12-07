import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";

export type OrderRow = {
  id: string; order_number: string; placed_at: string; total_minor: number; payment_status: string; fulfilment_status: string;
  fulfilment_method: string; payment_method: string; tracking_token: string; delivery_date: string | null;
  order_items: { product_id: string | null; product_name: string; variant_name: string; quantity: number; line_total_minor: number; image_url: string | null }[];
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
  return { viewer, orders: (data ?? []) as OrderRow[] };
}
