import Link from "next/link";
import { staffDb, one, pageOf, likeSafe } from "@/lib/admin/data";
import { formatMoney } from "@/lib/money";
import { formatDateTime, humanize } from "@/lib/utils";
import { PageHeader, Table, Td, FilterBar } from "@/components/admin/ui";
import { StatusBadge } from "@/components/common/status-badge";
import { ArafStageBadge } from "@/components/common/araf-stage-badge";
import { latestArafStatus } from "@/lib/payments/araf/tracker";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Orders" };
const PAGE = 30;
const FULFIL = ["pending_payment", "payment_confirmed", "preparing", "packed", "ready_for_pickup", "ready_for_dispatch", "out_for_delivery", "delivered", "failed_delivery", "returned", "cancelled", "refunded"];

export default async function OrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  const sp = await searchParams;
  const { sb, viewer } = await staffDb("orders.read", "/admin/orders");
  const page = pageOf(sp);
  const q = likeSafe(one(sp.q) ?? "");
  const status = one(sp.status);
  const payment = one(sp.payment);
  const env = one(sp.env) ?? "all";
  let query = sb.from("orders").select("id, order_number, placed_at, full_name, email, total_minor, payment_status, fulfilment_status, payment_method, fulfilment_method, delivery_date, environment, requires_attention, araf_checkout_sessions(status, created_at)", { count: "exact" });
  if (q) query = query.or(`order_number.ilike.%${q}%,email.ilike.%${q}%,full_name.ilike.%${q}%,phone.ilike.%${q}%`);
  if (status === "to_fulfil") query = query.in("fulfilment_status", ["payment_confirmed", "preparing", "packed", "ready_for_pickup", "ready_for_dispatch"]);
  else if (status) query = query.eq("fulfilment_status", status);
  if (payment === "unpaid") query = query.in("payment_status", ["unpaid", "pending"]);
  else if (payment === "araf_awaiting") query = query.eq("payment_method", "araf").in("payment_status", ["unpaid", "pending"]);
  else if (payment) query = query.eq("payment_status", payment);
  if (env !== "all") query = query.eq("environment", env);
  if (one(sp.attention)) query = query.eq("requires_attention", true);
  const { data, count } = await query.order("placed_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  const qs = (p: number) => { const u = new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === "string") as [string, string][]); u.set("page", String(p)); return `?${u}`; };
  return (
    <>
      <PageHeader title="Orders" description={`${count ?? 0} orders`} actions={viewer.permissions.has("reports.export") && <Button asChild size="sm" variant="outline"><a download href={`/api/admin/export?type=orders`}>Export CSV</a></Button>} />
      <FilterBar>
        <input name="q" defaultValue={one(sp.q)} placeholder="Order no., name, email, phone" className="field !w-72 !py-2 text-sm" aria-label="Search orders" />
        <select name="status" defaultValue={status ?? ""} className="field !w-auto !py-2 text-sm" aria-label="Fulfilment status"><option value="">All statuses</option><option value="to_fulfil">To fulfil</option>{FULFIL.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}</select>
        <select name="payment" defaultValue={payment ?? ""} className="field !w-auto !py-2 text-sm" aria-label="Payment status"><option value="">Any payment</option><option value="unpaid">Unpaid / pending</option><option value="araf_awaiting">Pay with ARAF · Submitted</option><option value="paid">Paid</option><option value="failed">Failed</option><option value="refunded">Refunded</option></select>
        <select name="env" defaultValue={env} className="field !w-auto !py-2 text-sm" aria-label="Environment"><option value="all">Live + test</option><option value="live">Live</option><option value="test">Test</option></select>
        <Button type="submit" size="sm">Filter</Button>
      </FilterBar>
      <Table head={["Order", "Placed", "Customer", "Total", "Payment", "Fulfilment", ""]} empty="No orders match.">
        {(data ?? []).map((o) => (
          <tr key={o.id} className={o.requires_attention ? "bg-[#fde8e6]/40" : undefined}>
            <Td><Link href={`/admin/orders/${o.id}`} className="font-semibold text-plum hover:underline">{o.order_number}</Link>{o.environment === "test" && <span className="ml-2 rounded bg-[#fdf1d8] px-1.5 text-[10px] font-bold uppercase text-[var(--color-warning)]">test</span>}</Td>
            <Td className="text-ink-muted">{formatDateTime(o.placed_at)}</Td>
            <Td><span className="block">{o.full_name}</span><span className="text-xs text-ink-muted">{o.email}</span></Td>
            <Td className="tabular-nums">{formatMoney(o.total_minor)}</Td>
            <Td><StatusBadge status={o.payment_status} /><span className="ml-1 text-xs text-ink-muted">{humanize(o.payment_method)}</span>{o.payment_method === "araf" && <span className="mt-1 block"><ArafStageBadge status={latestArafStatus(o.araf_checkout_sessions)} /></span>}</Td>
            <Td><StatusBadge status={o.fulfilment_status} /></Td>
            <Td>{o.requires_attention && <span className="text-xs font-semibold text-[var(--color-danger)]">Attention</span>}</Td>
          </tr>
        ))}
      </Table>
      <div className="mt-4 flex justify-between text-sm">
        {page > 1 ? <Link href={qs(page - 1)} className="font-semibold text-plum">← Previous</Link> : <span />}
        {(count ?? 0) > page * PAGE && <Link href={qs(page + 1)} className="font-semibold text-plum">Next →</Link>}
      </div>
    </>
  );
}
