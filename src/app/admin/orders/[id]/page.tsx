import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ExternalLink } from "lucide-react";
import { staffDb, listCouriers } from "@/lib/admin/data";
import { formatMoney, minorToMajorString } from "@/lib/money";
import { formatDate, formatDateTime, humanize } from "@/lib/utils";
import { PageHeader, Panel } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { StatusBadge } from "@/components/common/status-badge";
import { ActionButton } from "@/components/common/action-button";
import {
  addOrderNoteAction, approveRefundAction, assignCourierAction, cancelOrderAction, clearAttentionAction,
  completeManualRefundAction, rejectRefundAction, requestRefundAction, updateFulfilmentAction,
} from "@/app/admin/_actions/orders";
import { recheckPaymentAction, rejectBankTransferAction, verifyBankTransferAction } from "@/app/admin/_actions/payments";

export const metadata = { title: "Order" };

const NEXT: Record<string, string[]> = {
  payment_confirmed: ["preparing"],
  preparing: ["packed"],
  packed: ["ready_for_dispatch", "ready_for_pickup"],
  ready_for_pickup: ["delivered"],
  ready_for_dispatch: ["out_for_delivery"],
  out_for_delivery: ["delivered", "failed_delivery"],
  failed_delivery: ["ready_for_dispatch", "returned"],
  delivered: ["returned"],
};

export default async function OrderDetail({ params }: PageProps<"/admin/orders/[id]">) {
  const { id } = await params;
  const { sb, viewer } = await staffDb("orders.read", `/admin/orders/${id}`);
  const can = (p: Parameters<typeof viewer.permissions.has>[0]) => viewer.permissions.has(p);
  const { data: o } = await sb
    .from("orders")
    .select("*, order_items(*), order_status_history(*), order_notes(id, body, created_at, author_id), payments(*), refunds(*), deliveries(*, delivery_assignments(courier_id, is_active, assigned_at)), araf_checkout_sessions(id, status, external_session_id, created_at)")
    .eq("id", id)
    .maybeSingle();
  if (!o) notFound();

  const payments = [...(o.payments ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const refunds = [...(o.refunds ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const history = [...(o.order_status_history ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const delivery = Array.isArray(o.deliveries) ? o.deliveries[0] : o.deliveries;
  const activeCourier = delivery?.delivery_assignments?.find((a: { is_active: boolean }) => a.is_active)?.courier_id as string | undefined;
  const couriers = can("delivery.manage") && delivery ? await listCouriers() : [];
  const receiptUrls = new Map<string, string>();
  if (can("payments.verify")) {
    for (const p of payments.filter((p) => p.receipt_path)) {
      const { data } = await sb.storage.from("payment-receipts").createSignedUrl(p.receipt_path!, 300);
      if (data?.signedUrl) receiptUrls.set(p.id, data.signedUrl);
    }
  }
  const addr = o.delivery_address as { street: string; city: string; state: string; landmark?: string } | null;
  const paid = ["paid", "partially_refunded"].includes(o.payment_status);
  const refundable = o.total_minor - o.refunded_minor;
  const nextStatuses = (NEXT[o.fulfilment_status] ?? []).filter((s) => o.fulfilment_method === "pickup" ? s !== "ready_for_dispatch" : s !== "ready_for_pickup");
  const cancellable = ["pending_payment", "payment_confirmed", "preparing", "packed", "ready_for_pickup", "ready_for_dispatch", "failed_delivery"].includes(o.fulfilment_status);

  return (
    <>
      <PageHeader
        back={{ href: "/admin/orders", label: "Orders" }}
        title={o.order_number}
        description={`Placed ${formatDateTime(o.placed_at)} · ${o.environment === "test" ? "TEST MODE" : "Live"}`}
        actions={<><StatusBadge status={o.payment_status} /><StatusBadge status={o.fulfilment_status} /></>}
      />
      {o.requires_attention && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#fde8e6] p-4 text-sm text-[var(--color-danger)]">
          <span><AlertTriangle className="mr-2 inline size-4" />{o.attention_reason ?? "Requires attention"}</span>
          {can("orders.write") && <ActionButton size="sm" variant="outline" action={clearAttentionAction.bind(null, o.id)}>Mark handled</ActionButton>}
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          <Panel title="Items">
            <ul className="divide-y divide-border text-sm">
              {o.order_items.map((i: { id: string; product_name: string; variant_name: string; sku: string; quantity: number; unit_price_minor: number; line_total_minor: number; options: { selections?: { variant_id: string; quantity: number }[] } }) => (
                <li key={i.id} className="flex justify-between gap-3 py-3">
                  <span><span className="font-semibold text-plum">{i.product_name}</span> · {i.variant_name} <span className="text-ink-muted">({i.sku})</span><br /><span className="text-ink-muted">{i.quantity} × {formatMoney(i.unit_price_minor)}</span>{i.options?.selections?.length ? <span className="block text-xs text-ink-muted">Box selections: {i.options.selections.length} lines</span> : null}</span>
                  <span className="tabular-nums">{formatMoney(i.line_total_minor)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-1 border-t border-border pt-3 text-sm">
              <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatMoney(o.subtotal_minor)}</dd></div>
              {o.discount_minor > 0 && <div className="flex justify-between"><dt>Discount {o.coupon_code}</dt><dd>−{formatMoney(o.discount_minor)}</dd></div>}
              <div className="flex justify-between"><dt>Delivery</dt><dd>{formatMoney(o.delivery_fee_minor)}</dd></div>
              {o.tax_minor > 0 && <div className="flex justify-between"><dt>Tax</dt><dd>{formatMoney(o.tax_minor)}</dd></div>}
              <div className="flex justify-between font-semibold text-plum"><dt>Total</dt><dd>{formatMoney(o.total_minor)}</dd></div>
              {o.refunded_minor > 0 && <div className="flex justify-between"><dt>Refunded</dt><dd>{formatMoney(o.refunded_minor)}</dd></div>}
            </dl>
          </Panel>

          <Panel title="Payments">
            {payments.length === 0 && <p className="text-sm text-ink-muted">No payment attempts yet.</p>}
            <ul className="space-y-4">
              {payments.map((p) => (
                <li key={p.id} className="rounded-xl border border-border p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs">{p.reference}</span>
                    <span className="flex items-center gap-2">{humanize(p.provider)} <StatusBadge status={p.status} /></span>
                  </div>
                  <p className="mt-1 text-ink-muted">Expected {formatMoney(p.amount_minor)}{p.paid_amount_minor !== null && ` · Received ${formatMoney(p.paid_amount_minor)}`} · {formatDateTime(p.created_at)}</p>
                  {p.failure_reason && <p className="mt-1 text-[var(--color-danger)]">{p.failure_reason}</p>}
                  {receiptUrls.get(p.id) && <a href={receiptUrls.get(p.id)} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 font-semibold text-plum underline">View customer receipt <ExternalLink className="size-3" /></a>}
                  {p.provider === "bank_transfer" && ["initiated", "pending"].includes(p.status) && can("payments.verify") && (
                    <div className="mt-4 grid gap-4 lg:grid-cols-2">
                      <AdminForm action={verifyBankTransferAction.bind(null, p.id)} className="space-y-2 rounded-xl bg-cream p-3">
                        <p className="font-semibold text-plum">Confirm funds received</p>
                        <input name="amount" defaultValue={minorToMajorString(p.amount_minor)} className="field !py-2" aria-label="Amount received (₦)" inputMode="decimal" />
                        <input name="bank_reference" placeholder="Bank statement reference" className="field !py-2" required aria-label="Bank statement reference" />
                        <label className="flex items-start gap-2 text-xs"><input type="checkbox" name="confirm" className="mt-0.5" /> I have checked the business bank account and the funds have arrived. A receipt alone is not proof of payment.</label>
                        <Submit>Confirm payment</Submit>
                      </AdminForm>
                      <AdminForm action={rejectBankTransferAction.bind(null, p.id)} className="space-y-2 rounded-xl bg-cream p-3">
                        <p className="font-semibold text-plum">Funds not received</p>
                        <input name="reason" placeholder="Reason" className="field !py-2" aria-label="Reason" />
                        <Submit variant="outline">Mark not received</Submit>
                      </AdminForm>
                    </div>
                  )}
                  {["paystack", "flutterwave"].includes(p.provider) && ["initiated", "pending", "failed"].includes(p.status) && can("payments.verify") && (
                    <ActionButton className="mt-3" size="sm" variant="outline" action={recheckPaymentAction.bind(null, p.reference)}>Re-check with provider</ActionButton>
                  )}
                </li>
              ))}
            </ul>
            {o.araf_checkout_sessions?.length > 0 && (
              <p className="mt-4 text-sm">ARAF session: <Link className="underline" href={`/admin/payments/araf?q=${o.order_number}`}>{humanize(o.araf_checkout_sessions[0].status)}</Link></p>
            )}
          </Panel>

          {(paid || refunds.length > 0) && (can("refunds.request") || can("payments.read")) && (
            <Panel title="Refunds">
              <ul className="space-y-3 text-sm">
                {refunds.map((r) => (
                  <li key={r.id} className="rounded-xl border border-border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2"><span>{formatMoney(r.amount_minor)} · {humanize(r.method)}</span><StatusBadge status={r.status} /></div>
                    <p className="text-ink-muted">{r.reason}</p>
                    {r.status === "requested" && can("refunds.approve") && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <ActionButton size="sm" confirm={`Approve refund of ${formatMoney(r.amount_minor)}?`} action={approveRefundAction.bind(null, r.id)}>Approve</ActionButton>
                        <AdminForm action={rejectRefundAction.bind(null, r.id)} className="flex gap-2"><input name="reason" placeholder="Reason" className="field !w-40 !py-1.5" aria-label="Rejection reason" /><Submit variant="ghost">Reject</Submit></AdminForm>
                      </div>
                    )}
                    {r.status === "approved" && r.method === "manual_transfer" && can("refunds.approve") && (
                      <AdminForm action={completeManualRefundAction.bind(null, r.id)} className="mt-2 flex gap-2"><input name="reference" placeholder="Transfer reference" className="field !py-1.5" aria-label="Transfer reference" /><Submit>Record payout</Submit></AdminForm>
                    )}
                  </li>
                ))}
              </ul>
              {paid && refundable > 0 && can("refunds.request") && (
                <AdminForm action={requestRefundAction.bind(null, o.id)} className="mt-4 grid gap-2 sm:grid-cols-4">
                  <input name="amount" placeholder={`Max ${minorToMajorString(refundable)}`} inputMode="decimal" className="field !py-2" aria-label="Refund amount (₦)" />
                  <select name="method" className="field !py-2" aria-label="Refund method"><option value="provider">Via payment provider</option><option value="manual_transfer">Manual bank transfer</option></select>
                  <input name="reason" placeholder="Reason" className="field !py-2" aria-label="Reason" />
                  <Submit variant="outline">Request refund</Submit>
                </AdminForm>
              )}
            </Panel>
          )}

          <Panel title="Internal notes">
            <ul className="space-y-2 text-sm">{(o.order_notes ?? []).map((n: { id: string; body: string; created_at: string }) => <li key={n.id} className="rounded-xl bg-cream p-3"><p>{n.body}</p><p className="mt-1 text-xs text-ink-muted">{formatDateTime(n.created_at)}</p></li>)}</ul>
            {can("orders.write") && <AdminForm action={addOrderNoteAction.bind(null, o.id)} className="mt-3 flex gap-2"><input name="body" className="field !py-2" placeholder="Add a note (not visible to the customer)" aria-label="Note" /><Submit>Add</Submit></AdminForm>}
          </Panel>
        </div>

        <div className="space-y-6">
          {can("orders.write") && (nextStatuses.length > 0 || cancellable) && (
            <Panel title="Fulfilment">
              <div className="flex flex-wrap gap-2">
                {nextStatuses.map((s) => <ActionButton key={s} size="sm" disabled={!paid && s !== "returned"} action={updateFulfilmentAction.bind(null, o.id, s, undefined)}>Mark {humanize(s).toLowerCase()}</ActionButton>)}
              </div>
              {!paid && o.fulfilment_status === "pending_payment" && <p className="mt-2 text-xs text-ink-muted">Fulfilment unlocks automatically once payment is verified.</p>}
              {cancellable && can("orders.cancel") && (
                <AdminForm action={cancelOrderAction.bind(null, o.id)} className="mt-4 space-y-2 border-t border-border pt-4">
                  <input name="reason" placeholder="Cancellation reason" className="field !py-2" aria-label="Cancellation reason" />
                  <Submit variant="danger">Cancel order</Submit>
                  {paid && <p className="text-xs text-ink-muted">Paid orders: request a refund separately after cancelling.</p>}
                </AdminForm>
              )}
            </Panel>
          )}
          <Panel title="Customer">
            <p className="font-semibold">{o.full_name}</p>
            <p className="text-sm"><a className="underline" href={`mailto:${o.email}`}>{o.email}</a></p>
            <p className="text-sm"><a className="underline" href={`tel:${o.phone}`}>{o.phone}</a></p>
            {o.customer_id && can("customers.read") && <Link href={`/admin/customers?id=${o.customer_id}`} className="mt-2 inline-block text-sm font-semibold text-plum underline">Customer record</Link>}
          </Panel>
          <Panel title={o.fulfilment_method === "pickup" ? "Pickup" : "Delivery"}>
            {addr && <p className="text-sm">{addr.street}, {addr.city}, {addr.state}{addr.landmark ? ` · ${addr.landmark}` : ""}</p>}
            {o.delivery_date && <p className="mt-1 text-sm">Date: {formatDate(o.delivery_date)}</p>}
            {o.delivery_instructions && <p className="mt-2 rounded-xl bg-cream p-2 text-sm">{o.delivery_instructions}</p>}
            {delivery && (
              <div className="mt-3 border-t border-border pt-3 text-sm">
                <p>Delivery status: <StatusBadge status={delivery.status} /></p>
                {delivery.recipient_name && <p className="mt-1">Received by {delivery.recipient_name}</p>}
                {delivery.failure_reason && <p className="mt-1 text-[var(--color-danger)]">{delivery.failure_reason}</p>}
                {couriers.length > 0 && !["delivered", "cancelled"].includes(delivery.status) && (
                  <AdminForm action={assignCourierAction.bind(null, delivery.id)} className="mt-3 flex gap-2" reset={false}>
                    <select name="courier_id" defaultValue={activeCourier ?? ""} className="field !py-2" aria-label="Courier"><option value="">Choose courier…</option>{couriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                    <Submit>{activeCourier ? "Reassign" : "Assign"}</Submit>
                  </AdminForm>
                )}
              </div>
            )}
          </Panel>
          <Panel title="History">
            <ol className="space-y-2 text-sm">{history.map((h: { id: number; kind: string; to_status: string; note: string | null; created_at: string }) => <li key={h.id}><span className="font-semibold">{humanize(h.to_status)}</span> <span className="text-xs text-ink-muted">({h.kind}) {formatDateTime(h.created_at)}</span>{h.note && <p className="text-xs text-ink-muted">{h.note}</p>}</li>)}</ol>
          </Panel>
        </div>
      </div>
    </>
  );
}
