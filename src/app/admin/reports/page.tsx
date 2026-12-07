import Link from "next/link";
import { staffDb, one } from "@/lib/admin/data";
import { formatMoney } from "@/lib/money";
import { humanize, lagosToday } from "@/lib/utils";
import { PageHeader, Table, Td, Stat } from "@/components/admin/ui";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Reports" };
const GROUPS = ["day", "week", "month", "product", "variant", "category", "payment_method", "zone"];
type Row = { label: string; orders: number; units: number; gross_minor: number; discount_minor: number; refunded_minor: number; net_minor: number; cogs_minor: number; gross_profit_minor: number };

export default async function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  const sp = await searchParams;
  const { sb, viewer } = await staffDb("reports.view", "/admin/reports");
  const today = lagosToday();
  const d30 = new Date(Date.parse(today) - 29 * 86_400_000).toISOString().slice(0, 10);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(one(sp.from) ?? "") ? one(sp.from)! : d30;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(one(sp.to) ?? "") ? one(sp.to)! : today;
  const group = GROUPS.includes(one(sp.group) ?? "") ? one(sp.group)! : "day";
  const env = one(sp.env) === "test" ? "test" : "live";
  const { data, error } = await sb.rpc("report_sales", { p_from: `${from}T00:00:00+01:00`, p_to: `${to}T23:59:59.999+01:00`, p_group: group, p_environment: env });
  const rows = (data ?? []) as Row[];
  const sum = (k: keyof Row) => rows.reduce((n, r) => n + Number(r[k] ?? 0), 0);
  const qs = new URLSearchParams({ from, to, group, env }).toString();
  return (
    <>
      <PageHeader title="Reports" description="Sales are counted when payment is verified, in Lagos time. Test-mode orders are excluded unless you choose test data."
        actions={viewer.permissions.has("reports.export") && <>
          <Button asChild size="sm" variant="outline"><a download href={`/api/admin/export?type=sales&${qs}`}>Export this report</a></Button>
          <Button asChild size="sm" variant="ghost"><a download href="/api/admin/export?type=inventory">Inventory CSV</a></Button>
        </>} />
      <form method="get" className="mb-6 flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="from">From</label><input id="from" name="from" type="date" defaultValue={from} className="field !py-2 text-sm" /></div>
        <div><label className="label" htmlFor="to">To</label><input id="to" name="to" type="date" defaultValue={to} className="field !py-2 text-sm" /></div>
        <div><label className="label" htmlFor="group">Group by</label><select id="group" name="group" defaultValue={group} className="field !py-2 text-sm">{GROUPS.map((g) => <option key={g} value={g}>{humanize(g)}</option>)}</select></div>
        <div><label className="label" htmlFor="env">Data</label><select id="env" name="env" defaultValue={env} className="field !py-2 text-sm"><option value="live">Live</option><option value="test">Test mode</option></select></div>
        <Button type="submit" size="sm">Run</Button>
      </form>
      {error && <p className="mb-4 rounded-lg bg-[#fde8e6] p-3 text-sm text-[var(--color-danger)]">Could not run this report.</p>}
      {env === "test" && <p className="mb-4 rounded-lg bg-[#fdf1d8] p-3 text-sm text-[var(--color-warning)]">Showing TEST data — not real revenue.</p>}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Orders" value={sum("orders")} />
        <Stat label="Gross sales" value={formatMoney(sum("gross_minor"))} />
        <Stat label="Discounts" value={formatMoney(sum("discount_minor"))} />
        <Stat label="Refunds" value={formatMoney(sum("refunded_minor"))} />
        <Stat label="Net sales" value={formatMoney(sum("net_minor"))} hint={sum("cogs_minor") ? `Gross profit ${formatMoney(sum("gross_profit_minor"))}` : "Add batch unit costs to see margin"} />
      </div>
      <Table head={[humanize(group), "Orders", "Units", "Gross", "Discounts", "Refunds", "Net", "Cost of goods", "Gross profit"]} empty="No paid orders in this period.">
        {rows.map((r) => (
          <tr key={r.label}>
            <Td className="font-medium">{r.label}</Td>
            <Td className="tabular-nums">{r.orders}</Td>
            <Td className="tabular-nums">{r.units}</Td>
            <Td className="tabular-nums">{formatMoney(r.gross_minor)}</Td>
            <Td className="tabular-nums">{formatMoney(r.discount_minor)}</Td>
            <Td className="tabular-nums">{formatMoney(r.refunded_minor)}</Td>
            <Td className="tabular-nums font-semibold">{formatMoney(r.net_minor)}</Td>
            <Td className="tabular-nums">{formatMoney(r.cogs_minor)}</Td>
            <Td className="tabular-nums">{formatMoney(r.gross_profit_minor)}</Td>
          </tr>
        ))}
      </Table>
      <p className="mt-4 text-xs text-ink-muted">Order-level discounts and refunds are allocated across lines in product views. See <Link href="/admin/inventory" className="underline">Inventory</Link> for stock valuation.</p>
    </>
  );
}
