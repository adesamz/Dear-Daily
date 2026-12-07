import Link from "next/link";
import { staffDb, one, pageOf, likeSafe } from "@/lib/admin/data";
import { formatMoney } from "@/lib/money";
import { formatDateTime, humanize } from "@/lib/utils";
import { PageHeader, Table, Td, FilterBar, Stat } from "@/components/admin/ui";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Payments" };
const PAGE = 40;
const STATUSES = ["initiated", "pending", "success", "failed", "abandoned", "expired", "reversed", "amount_mismatch"];

type Row = { id: string; reference: string; provider: string; amount_minor: number; paid_amount_minor: number | null; status: string; environment: string; channel: string | null; receipt_path: string | null; created_at: string; verified_at: string | null; orders: { id: string; order_number: string; full_name: string } | null };

export default async function PaymentsPage({ searchParams }: PageProps<"/admin/payments">) {
  const sp = await searchParams;
  const { sb, viewer } = await staffDb("payments.read", "/admin/payments");
  const page = pageOf(sp);
  const status = one(sp.status);
  const provider = one(sp.provider);
  const env = one(sp.env) ?? "all";
  const q = likeSafe(one(sp.q) ?? "");
  let query = sb.from("payments").select("id, reference, provider, amount_minor, paid_amount_minor, status, environment, channel, receipt_path, created_at, verified_at, orders(id, order_number, full_name)", { count: "exact" });
  if (status) query = query.eq("status", status);
  if (provider) query = query.eq("provider", provider);
  if (env !== "all") query = query.eq("environment", env);
  if (q) query = query.ilike("reference", `%${q}%`);
  const [{ data, count }, pendingBank, mismatches] = await Promise.all([
    query.order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1),
    sb.from("payments").select("id", { count: "exact", head: true }).eq("provider", "bank_transfer").eq("status", "pending"),
    sb.from("payments").select("id", { count: "exact", head: true }).eq("status", "amount_mismatch"),
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const qs = (p: number) => { const u = new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === "string") as [string, string][]); u.set("page", String(p)); return `?${u}`; };
  return (
    <>
      <PageHeader title="Payments" description="Every payment attempt. An order is only paid when the server verifies the payment with the provider or a finance officer confirms a bank transfer."
        actions={<>{viewer.permissions.has("reports.export") && <Button asChild size="sm" variant="outline"><a download href="/api/admin/export?type=payments">Export CSV</a></Button>}<Button asChild size="sm" variant="ghost"><Link href="/admin/payments/reconciliation">Reconciliation</Link></Button></>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <Link href="?status=pending&provider=bank_transfer"><Stat label="Bank transfers awaiting verification" value={pendingBank.count ?? 0} tone={pendingBank.count ? "warning" : undefined} hint="Open the order to verify against your bank statement" /></Link>
        <Link href="?status=amount_mismatch"><Stat label="Amount mismatches" value={mismatches.count ?? 0} tone={mismatches.count ? "danger" : undefined} hint="Never auto-confirmed" /></Link>
      </div>
      <FilterBar>
        <input name="q" defaultValue={one(sp.q)} placeholder="Reference" aria-label="Reference" className="field !w-56 !py-2 text-sm" />
        <select name="status" defaultValue={status ?? ""} aria-label="Status" className="field !w-auto !py-2 text-sm"><option value="">Any status</option>{STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}</select>
        <select name="provider" defaultValue={provider ?? ""} aria-label="Provider" className="field !w-auto !py-2 text-sm"><option value="">Any method</option><option value="paystack">Paystack</option><option value="flutterwave">Flutterwave</option><option value="bank_transfer">Bank transfer</option><option value="araf">ARAF</option></select>
        <select name="env" defaultValue={env} aria-label="Environment" className="field !w-auto !py-2 text-sm"><option value="all">Live + test</option><option value="live">Live</option><option value="test">Test</option></select>
        <Button type="submit" size="sm">Filter</Button>
      </FilterBar>
      <Table head={["Reference", "Order", "Method", "Amount", "Status", "Created", "Verified"]} empty="No payments match.">
        {rows.map((p) => (
          <tr key={p.id}>
            <Td><span className="font-mono text-xs">{p.reference}</span>{p.environment === "test" && <span className="ml-2 rounded bg-[#fdf1d8] px-1.5 text-[10px] font-bold uppercase text-[var(--color-warning)]">test</span>}</Td>
            <Td>{p.orders ? <Link href={`/admin/orders/${p.orders.id}`} className="font-semibold text-plum hover:underline">{p.orders.order_number}</Link> : "—"}<span className="block text-xs text-ink-muted">{p.orders?.full_name}</span></Td>
            <Td>{humanize(p.provider)}{p.channel && <span className="block text-xs text-ink-muted">{p.channel}</span>}{p.receipt_path && <span className="block text-xs text-berry-700">receipt uploaded</span>}</Td>
            <Td className="tabular-nums">{formatMoney(p.amount_minor)}{p.paid_amount_minor != null && p.paid_amount_minor !== p.amount_minor && <span className="block text-xs text-[var(--color-danger)]">received {formatMoney(p.paid_amount_minor)}</span>}</Td>
            <Td><StatusBadge status={p.status} /></Td>
            <Td className="text-ink-muted">{formatDateTime(p.created_at)}</Td>
            <Td className="text-ink-muted">{p.verified_at ? formatDateTime(p.verified_at) : "—"}</Td>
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
