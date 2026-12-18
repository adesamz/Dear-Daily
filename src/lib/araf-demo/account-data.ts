import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export type ArafAccountData = {
  orders: Array<{ id: string; order_number: string; created_at: string; total_minor: number; currency: string; status: string; payment_status: string }>;
  payments: Array<{ id: string; order_id: string; reference: string; provider: string; status: string; amount_minor: number; currency: string; created_at: string; paid_at: string | null }>;
  arafSessions: Array<{ id: string; order_id: string; payment_id: string | null; status: string; external_session_id: string | null; created_at: string }>;
};

export async function getArafAccountData(userId: string): Promise<ArafAccountData> {
  try {
    const db = createAdminClient();
    const { data: orders } = await db
      .from("orders")
      .select("id,order_number,created_at,total_minor,currency,status,payment_status")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(20);
    const orderIds = (orders ?? []).map((o) => o.id);
    const [{ data: payments }, { data: arafSessions }] = orderIds.length
      ? await Promise.all([
          db.from("payments").select("id,order_id,reference,provider,status,amount_minor,currency,created_at,paid_at").in("order_id", orderIds).order("created_at", { ascending: false }).limit(50),
          db.from("araf_checkout_sessions").select("id,order_id,payment_id,status,external_session_id,created_at").in("order_id", orderIds).order("created_at", { ascending: false }).limit(50),
        ])
      : [{ data: [] as ArafAccountData["payments"] }, { data: [] as ArafAccountData["arafSessions"] }];
    return {
      orders: (orders ?? []) as ArafAccountData["orders"],
      payments: (payments ?? []) as ArafAccountData["payments"],
      arafSessions: (arafSessions ?? []) as ArafAccountData["arafSessions"],
    };
  } catch {
    return { orders: [], payments: [], arafSessions: [] };
  }
}
