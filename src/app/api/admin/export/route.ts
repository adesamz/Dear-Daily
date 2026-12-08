import { connection } from "next/server";
import { getViewer, type Permission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { logger } from "@/lib/logger";

/** CSV exports for staff. Uses the caller's own session, so RLS applies to every row exported. */
const TYPES: Record<string, Permission> = { orders: "orders.read", payments: "payments.read", sales: "reports.view", inventory: "inventory.read" };
const MAX_ROWS = 10_000;

function csvCell(v: unknown) {
  if (v === null || v === undefined) return "";
  let s = typeof v === "object" ? JSON.stringify(v) : String(v);
  // Neutralise spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function toCsv(rows: Record<string, unknown>[], columns: string[]) {
  return [columns.join(","), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(","))].join("\r\n") + "\r\n";
}
const kobo = (v: unknown) => (v == null ? "" : (Number(v) / 100).toFixed(2));
const isDate = (s: string | null) => Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s));

export async function GET(req: Request) {
  await connection();
  const url = new URL(req.url);
  const type = url.searchParams.get("type") ?? "";
  const need = TYPES[type];
  const viewer = await getViewer();
  if (!need) return Response.json({ error: "unknown_export" }, { status: 400 });
  if (!viewer || viewer.needsMfa || !viewer.permissions.has("reports.export") || !viewer.permissions.has(need)) return Response.json({ error: "forbidden" }, { status: 403 });
  const sb = await createClient();
  let rows: Record<string, unknown>[] = [];
  let columns: string[] = [];

  if (type === "orders") {
    const { data, error } = await sb.from("orders").select("order_number, placed_at, environment, full_name, email, phone, fulfilment_method, payment_method, payment_status, fulfilment_status, subtotal_minor, discount_minor, delivery_fee_minor, tax_minor, total_minor, coupon_code, delivery_date").order("placed_at", { ascending: false }).limit(MAX_ROWS);
    if (error) return Response.json({ error: "query_failed" }, { status: 500 });
    columns = ["order_number", "placed_at", "environment", "full_name", "email", "phone", "fulfilment_method", "payment_method", "payment_status", "fulfilment_status", "subtotal_ngn", "discount_ngn", "delivery_fee_ngn", "tax_ngn", "total_ngn", "coupon_code", "delivery_date"];
    rows = (data ?? []).map((o) => ({ ...o, subtotal_ngn: kobo(o.subtotal_minor), discount_ngn: kobo(o.discount_minor), delivery_fee_ngn: kobo(o.delivery_fee_minor), tax_ngn: kobo(o.tax_minor), total_ngn: kobo(o.total_minor) }));
  } else if (type === "payments") {
    const { data, error } = await sb.from("payments").select("reference, provider, environment, status, amount_minor, paid_amount_minor, currency, channel, created_at, verified_at, orders(order_number)").order("created_at", { ascending: false }).limit(MAX_ROWS);
    if (error) return Response.json({ error: "query_failed" }, { status: 500 });
    columns = ["reference", "order_number", "provider", "environment", "status", "amount_ngn", "paid_ngn", "currency", "channel", "created_at", "verified_at"];
    rows = (data ?? []).map((p) => ({ ...p, order_number: (p.orders as unknown as { order_number: string } | null)?.order_number, amount_ngn: kobo(p.amount_minor), paid_ngn: kobo(p.paid_amount_minor) }));
  } else if (type === "sales") {
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const group = url.searchParams.get("group") ?? "day";
    const env = url.searchParams.get("env") === "test" ? "test" : "live";
    if (!isDate(from) || !isDate(to)) return Response.json({ error: "invalid_range" }, { status: 400 });
    const { data, error } = await sb.rpc("report_sales", { p_from: `${from}T00:00:00+01:00`, p_to: `${to}T23:59:59.999+01:00`, p_group: group, p_environment: env });
    if (error) return Response.json({ error: "query_failed" }, { status: 400 });
    columns = ["label", "orders", "units", "gross_ngn", "discount_ngn", "refunded_ngn", "net_ngn", "cogs_ngn", "gross_profit_ngn"];
    rows = ((data ?? []) as Record<string, unknown>[]).map((r) => ({ ...r, gross_ngn: kobo(r.gross_minor), discount_ngn: kobo(r.discount_minor), refunded_ngn: kobo(r.refunded_minor), net_ngn: kobo(r.net_minor), cogs_ngn: kobo(r.cogs_minor), gross_profit_ngn: kobo(r.gross_profit_minor) }));
  } else if (type === "inventory") {
    const { data, error } = await sb.rpc("report_inventory");
    if (error) return Response.json({ error: "query_failed" }, { status: 500 });
    columns = ["product", "variant", "sku", "sellable", "available", "reserved", "sold", "damaged", "expired", "next_expiry", "valuation_ngn"];
    rows = ((data ?? []) as Record<string, unknown>[]).map((r) => ({ ...r, valuation_ngn: kobo(r.valuation_minor) }));
  }

  logger.info("admin_export", { type, rows: rows.length, actor: viewer.id });
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(toCsv(rows, columns), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="dear-and-daily-${type}-${stamp}.csv"`,
      "cache-control": "no-store",
    },
  });
}
