import Link from "next/link";
import { staffDb, one } from "@/lib/admin/data";
import { formatMoney } from "@/lib/money";
import { formatDateTime, humanize } from "@/lib/utils";
import { PageHeader, Panel, Empty } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { StatusBadge } from "@/components/common/status-badge";
import { resolveReconciliationAction } from "@/app/admin/_actions/payments";

export const metadata = { title: "Reconciliation" };

type Rec = { id: string; provider: string; reference: string | null; expected_amount_minor: number | null; provider_amount_minor: number | null; expected_currency: string | null; provider_currency: string | null; provider_status: string | null; result: string; notes: string | null; resolved_at: string | null; checked_at: string; payments: { id: string; status: string; orders: { id: string; order_number: string } | null } | null };

export default async function ReconciliationPage({ searchParams }: PageProps<"/admin/payments/reconciliation">) {
  const sp = await searchParams;
  const { sb, viewer } = await staffDb("payments.read", "/admin/payments/reconciliation");
  const show = one(sp.show) ?? "open";
  let q = sb.from("payment_reconciliations").select("*, payments(id, status, orders(id, order_number))").neq("result", "matched");
  if (show === "open") q = q.is("resolved_at", null);
  const [{ data }, { count: matched }] = await Promise.all([
    q.order("checked_at", { ascending: false }).limit(100),
    sb.from("payment_reconciliations").select("id", { count: "exact", head: true }).eq("result", "matched"),
  ]);
  const rows = (data ?? []) as unknown as Rec[];
  const canResolve = viewer.permissions.has("payments.verify");
  return (
    <>
      <PageHeader title="Reconciliation" back={{ href: "/admin/payments", label: "Payments" }}
        description={`Discrepancies between our records and the provider's. A scheduled job re-checks pending payments; mismatches are never auto-confirmed. ${matched ?? 0} checks matched.`}
        actions={<div className="flex gap-2 text-sm">{["open", "all"].map((s) => <Link key={s} href={`?show=${s}`} className={`rounded-full px-4 py-2 font-semibold ${s === show ? "bg-plum text-white" : "bg-white text-plum ring-1 ring-border"}`}>{s === "open" ? "Unresolved" : "All"}</Link>)}</div>} />
      {rows.length === 0 ? <Empty>No discrepancies {show === "open" ? "to resolve" : "recorded"}.</Empty> : (
        <div className="space-y-4">
          {rows.map((r) => (
            <Panel key={r.id} title={humanize(r.result)} actions={<span className="text-xs text-ink-muted">{humanize(r.provider)} · {formatDateTime(r.checked_at)}</span>}>
              <dl className="grid gap-3 text-sm sm:grid-cols-4">
                <div><dt className="text-xs text-ink-muted">Reference</dt><dd className="font-mono text-xs">{r.reference ?? "—"}</dd></div>
                <div><dt className="text-xs text-ink-muted">Order</dt><dd>{r.payments?.orders ? <Link href={`/admin/orders/${r.payments.orders.id}`} className="font-semibold text-plum hover:underline">{r.payments.orders.order_number}</Link> : "—"} {r.payments && <StatusBadge status={r.payments.status} />}</dd></div>
                <div><dt className="text-xs text-ink-muted">Expected</dt><dd className="tabular-nums">{r.expected_amount_minor != null ? formatMoney(r.expected_amount_minor) : "—"} {r.expected_currency}</dd></div>
                <div><dt className="text-xs text-ink-muted">Provider reported</dt><dd className="tabular-nums">{r.provider_amount_minor != null ? formatMoney(r.provider_amount_minor) : "—"} {r.provider_currency} {r.provider_status && `· ${r.provider_status}`}</dd></div>
              </dl>
              {r.notes && <p className="mt-3 whitespace-pre-line rounded-lg bg-cream p-3 text-xs">{r.notes}</p>}
              {r.resolved_at ? <p className="mt-3 text-xs font-semibold text-sage">Resolved {formatDateTime(r.resolved_at)}</p> : canResolve && (
                <AdminForm action={resolveReconciliationAction.bind(null, r.id)} className="mt-4 flex flex-wrap gap-2">
                  <input name="notes" required minLength={3} placeholder="What was done (e.g. refunded overpayment, customer paid balance)" aria-label="Resolution notes" className="field !py-2 flex-1 text-sm" />
                  <Submit>Mark resolved</Submit>
                </AdminForm>
              )}
            </Panel>
          ))}
        </div>
      )}
    </>
  );
}
