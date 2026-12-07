import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { staffDb, one } from "@/lib/admin/data";
import { formatMoney } from "@/lib/money";
import { formatDate, humanize } from "@/lib/utils";
import { PageHeader, Panel, Stat } from "@/components/admin/ui";

type Dash = {
  sales_today_minor: number; sales_week_minor: number; sales_month_minor: number;
  range: { gross_order_value_minor: number; orders: number; paid_orders: number; collected_minor: number; refunded_minor: number; discount_minor: number; net_revenue_minor: number; average_order_value_minor: number };
  pending_orders: number; pending_payments: number; awaiting_bank_verification: number; attention: number; completed_deliveries: number; repeat_customers: number;
  bestsellers: { name: string; units: number; revenue_minor: number }[];
  low_stock: { product: string; variant: string; sku: string; qty: number }[];
  near_expiry: { id: string; batch_number: string; expires_on: string; qty_available: number; product: string; variant: string }[];
  revenue_by_provider: { provider: string; amount_minor: number; payments: number }[];
  sales_by_category: { category: string; revenue_minor: number }[];
  daily: { day: string; collected_minor: number; orders: number }[];
  test_mode_orders: number;
};

const RANGES = [7, 30, 90];

export default async function Dashboard({ searchParams }: PageProps<"/admin">) {
  const sp = await searchParams;
  const days = RANGES.includes(Number(one(sp.days))) ? Number(one(sp.days)) : 30;
  const { sb } = await staffDb("dashboard.view");
  const to = new Date();
  const from = new Date(to.getTime() - days * 86_400_000);
  const { data, error } = await sb.rpc("admin_dashboard", { p_from: from.toISOString(), p_to: to.toISOString() });
  if (error) throw error;
  const d = data as Dash;
  const max = Math.max(1, ...d.daily.map((x) => x.collected_minor));
  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Live-mode figures from verified payments only. Test-mode orders are excluded."
        actions={RANGES.map((r) => <Link key={r} href={`/admin?days=${r}`} className={`rounded-full px-4 py-2 text-sm font-semibold ${r === days ? "bg-plum text-white" : "bg-white text-plum ring-1 ring-border"}`}>{r} days</Link>)}
      />
      {d.test_mode_orders > 0 && <p className="mb-6 rounded-xl bg-[#fdf1d8] p-3 text-sm text-[var(--color-warning)]">{d.test_mode_orders} test-mode order{d.test_mode_orders > 1 ? "s" : ""} in this period are not counted in revenue.</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Sales today" value={formatMoney(d.sales_today_minor)} />
        <Stat label="This week" value={formatMoney(d.sales_week_minor)} />
        <Stat label="This month" value={formatMoney(d.sales_month_minor)} />
        <Stat label={`Net revenue (${days}d)`} value={formatMoney(d.range.net_revenue_minor)} hint={`${d.range.paid_orders} paid of ${d.range.orders} orders · AOV ${formatMoney(d.range.average_order_value_minor)}`} />
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Link href="/admin/orders?status=to_fulfil"><Stat label="To fulfil" value={d.pending_orders} /></Link>
        <Link href="/admin/orders?payment=unpaid"><Stat label="Awaiting payment" value={d.pending_payments} /></Link>
        <Link href="/admin/payments?status=pending&provider=bank_transfer"><Stat label="Bank transfers to verify" value={d.awaiting_bank_verification} tone={d.awaiting_bank_verification ? "warning" : undefined} /></Link>
        <Link href="/admin/orders?attention=1"><Stat label="Needs attention" value={d.attention} tone={d.attention ? "danger" : undefined} /></Link>
        <Stat label="Repeat customers" value={d.repeat_customers} hint={`${d.completed_deliveries} deliveries completed (${days}d)`} />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Panel title={`Collected per day (${days}d)`}>
          {d.daily.length === 0 ? <p className="text-sm text-ink-muted">No paid live orders in this period yet.</p> : (
            <div className="flex h-48 items-end gap-1" role="img" aria-label="Bar chart of daily collected revenue">
              {d.daily.map((x) => (
                <div key={x.day} className="group relative flex-1">
                  <div className="rounded-t bg-berry/80 transition group-hover:bg-plum" style={{ height: `${Math.max(4, (x.collected_minor / max) * 180)}px` }} />
                  <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded bg-plum px-2 py-1 text-xs text-white group-hover:block">{formatDate(x.day)} · {formatMoney(x.collected_minor)} · {x.orders} orders</span>
                </div>
              ))}
            </div>
          )}
        </Panel>
        <Panel title="Revenue by payment method">
          {d.revenue_by_provider.length === 0 ? <p className="text-sm text-ink-muted">No verified payments yet.</p> : (
            <ul className="space-y-2 text-sm">{d.revenue_by_provider.map((r) => <li key={r.provider} className="flex justify-between"><span>{humanize(r.provider)} ({r.payments})</span><span className="tabular-nums">{formatMoney(r.amount_minor)}</span></li>)}</ul>
          )}
        </Panel>
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Panel title="Bestsellers">
          {d.bestsellers.length === 0 ? <p className="text-sm text-ink-muted">No sales yet.</p> : <ol className="space-y-2 text-sm">{d.bestsellers.map((b) => <li key={b.name} className="flex justify-between gap-2"><span>{b.name}</span><span className="text-ink-muted">{b.units} units</span></li>)}</ol>}
        </Panel>
        <Panel title="Low stock" actions={<Link href="/admin/inventory" className="text-xs font-semibold text-plum underline">Inventory</Link>}>
          {d.low_stock.length === 0 ? <p className="text-sm text-ink-muted">All good.</p> : <ul className="space-y-2 text-sm">{d.low_stock.map((l) => <li key={l.sku} className="flex justify-between gap-2"><span>{l.product} · {l.variant}</span><span className={l.qty <= 0 ? "font-semibold text-[var(--color-danger)]" : "text-[var(--color-warning)]"}>{l.qty}</span></li>)}</ul>}
        </Panel>
        <Panel title="Expiring soon" actions={<Link href="/admin/inventory/batches" className="text-xs font-semibold text-plum underline">Batches</Link>}>
          {d.near_expiry.length === 0 ? <p className="text-sm text-ink-muted">Nothing expiring soon.</p> : <ul className="space-y-2 text-sm">{d.near_expiry.map((b) => <li key={b.id} className="flex justify-between gap-2"><span><AlertTriangle className="mr-1 inline size-3.5 text-[var(--color-warning)]" />{b.product} · {b.variant} ({b.qty_available})</span><span className="text-ink-muted">{formatDate(b.expires_on)}</span></li>)}</ul>}
        </Panel>
      </div>
    </>
  );
}
