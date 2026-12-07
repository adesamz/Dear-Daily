import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth";

export type MyDelivery = {
  delivery_id: string; order_number: string; status: string; scheduled_date: string | null; slot_label: string | null;
  recipient: string; phone: string; address: { street: string; city: string; state: string; landmark?: string } | null;
  instructions: string | null; items: { name: string; variant: string; quantity: number }[] | null; fulfilment_status: string;
};

export async function myDeliveries(includeDone = false) {
  await requirePermission("delivery.perform", "/delivery");
  const sb = await createClient();
  const { data, error } = await sb.rpc("my_deliveries", { p_include_done: includeDone });
  if (error) throw error;
  return (data ?? []) as MyDelivery[];
}
