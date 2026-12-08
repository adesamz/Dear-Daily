import "server-only";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { getViewer } from "@/lib/auth";

export type CustomerOrder = {
  id: string;
  order_number: string;
  tracking_token: string;
  full_name: string;
  email: string;
  phone: string;
  user_id: string | null;
  payment_status: string;
  fulfilment_status: string;
  fulfilment_method: string;
  payment_method: string;
  environment: string;
  total_minor: number;
  subtotal_minor: number;
  discount_minor: number;
  delivery_fee_minor: number;
  tax_minor: number;
  currency: string;
  delivery_date: string | null;
  delivery_address: { street: string; city: string; state: string; landmark?: string } | null;
  reservation_expires_at: string | null;
  placed_at: string;
  items: { product_name: string; variant_name: string; quantity: number; line_total_minor: number; image_url: string | null; options: Record<string, unknown> }[];
};

function tokenMatches(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Load an order for a customer-facing page. Access requires the unguessable tracking token from the
 * confirmation link/email, or being the signed-in owner. Never exposes internal notes or costs.
 */
export async function loadCustomerOrder(orderNumber: string, token: string | null): Promise<CustomerOrder | null> {
  if (!/^(DD|CUL)-\d{1,12}$/i.test(orderNumber)) return null;
  const { data } = await createAdminClient()
    .from("orders")
    .select(
      "id, order_number, tracking_token, full_name, email, phone, user_id, payment_status, fulfilment_status, fulfilment_method, payment_method, environment, total_minor, subtotal_minor, discount_minor, delivery_fee_minor, tax_minor, currency, delivery_date, delivery_address, reservation_expires_at, placed_at, items:order_items(product_name, variant_name, quantity, line_total_minor, image_url, options)",
    )
    .eq("order_number", orderNumber.toUpperCase())
    .maybeSingle();
  if (!data) return null;
  const order = data as unknown as CustomerOrder;
  if (token && tokenMatches(token, order.tracking_token)) return order;
  const viewer = await getViewer();
  if (viewer && order.user_id === viewer.id) return order;
  return null;
}
