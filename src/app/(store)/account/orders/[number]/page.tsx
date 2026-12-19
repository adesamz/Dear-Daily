import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ArafTracker } from "@/components/store/araf-tracker";
import { requireUser } from "@/lib/auth";
import { cancelMyOrderAction, reorderAction } from "@/app/actions/account";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime, humanize } from "@/lib/utils";
import { StatusBadge } from "@/components/common/status-badge";
import { ActionButton } from "@/components/common/action-button";
import { ReviewForm } from "@/components/account/review-form";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Order details", robots: { index: false } };

export default async function OrderDetail({ params }: PageProps<"/account/orders/[number]">) {
  const { number } = await params;
  const viewer = await requireUser(`/account/orders/${number}`);
  const sb = await createClient();
  const { data: o } = await sb
    .from("orders")
    .select("id, order_number, placed_at, total_minor, subtotal_minor, discount_minor, delivery_fee_minor, tax_minor, refunded_minor, payment_status, fulfilment_status, fulfilment_method, payment_method, tracking_token, delivery_date, delivery_address, coupon_code, order_items(product_id, product_name, variant_name, quantity, unit_price_minor, line_total_minor), order_status_history(to_status, kind, created_at)")
    .eq("user_id", viewer.id)
    .eq("order_number", number.toUpperCase())
    .maybeSingle();
  if (!o) notFound();
  // Pay with ARAF status (the order was loaded for this signed-in owner only; sessions are not customer-readable via RLS).
  const arafStatus = o.payment_method === "araf"
    ? (await createAdminClient().from("araf_checkout_sessions").select("status").eq("order_id", o.id).neq("status", "initiated").order("created_at", { ascending: false }).limit(1).maybeSingle()).data?.status ?? null
    : null;
  const { data: reviewed } = await sb.from("reviews").select("product_id").eq("user_id", viewer.id);
  const reviewedIds = new Set((reviewed ?? []).map((r) => r.product_id));
  const addr = o.delivery_address as { street: string; city: string; state: string; landmark?: string } | null;
  const unpaid = o.fulfilment_status === "pending_payment" && ["unpaid", "failed", "pending"].includes(o.payment_status);
  const history = [...(o.order_status_history ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/account/orders" className="text-sm text-ink-muted hover:underline">← All orders</Link>
          <h1 className="display-md mt-2">{o.order_number}</h1>
          <p className="mt-1 text-ink-muted">Placed {formatDateTime(o.placed_at)}</p>
        </div>
        <div className="flex flex-wrap gap-2"><StatusBadge status={o.payment_status} /><StatusBadge status={o.fulfilment_status} /></div>
      </header>
      {o.payment_method === "araf" && <ArafTracker status={arafStatus} />}
      <div className="flex flex-wrap gap-3">
        {unpaid && <Button asChild><Link href={`/checkout/payment?order=${o.order_number}&t=${o.tracking_token}`}>Complete payment</Link></Button>}
        <ActionButton variant="outline" action={reorderAction.bind(null, o.id)} pendingLabel="Adding…">Order again</ActionButton>
        {unpaid && o.payment_status !== "pending" && <ActionButton variant="ghost" confirm="Cancel this unpaid order?" action={cancelMyOrderAction.bind(null, o.id)}>Cancel order</ActionButton>}
      </div>
      <section className="rounded-[1.5rem] bg-white p-6 ring-1 ring-border">
        <ul className="divide-y divide-border">
          {o.order_items.map((i, n) => (
            <li key={n} className="py-4">
              <div className="flex justify-between gap-3"><span><span className="font-semibold text-plum">{i.product_name}</span> <span className="text-sm text-ink-muted">· {i.variant_name} × {i.quantity}</span></span><span className="tabular-nums">{formatMoney(i.line_total_minor)}</span></div>
              {o.fulfilment_status === "delivered" && i.product_id && !reviewedIds.has(i.product_id) && <ReviewForm productId={i.product_id} productName={i.product_name} />}
            </li>
          ))}
        </ul>
        <dl className="mt-4 space-y-1.5 border-t border-border pt-4 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatMoney(o.subtotal_minor)}</dd></div>
          {o.discount_minor > 0 && <div className="flex justify-between"><dt>Discount {o.coupon_code && `(${o.coupon_code})`}</dt><dd>−{formatMoney(o.discount_minor)}</dd></div>}
          <div className="flex justify-between"><dt>Delivery</dt><dd>{o.delivery_fee_minor ? formatMoney(o.delivery_fee_minor) : "Free"}</dd></div>
          {o.tax_minor > 0 && <div className="flex justify-between"><dt>Tax</dt><dd>{formatMoney(o.tax_minor)}</dd></div>}
          <div className="flex justify-between font-semibold text-plum"><dt>Total</dt><dd>{formatMoney(o.total_minor)}</dd></div>
          {o.refunded_minor > 0 && <div className="flex justify-between text-sage"><dt>Refunded</dt><dd>{formatMoney(o.refunded_minor)}</dd></div>}
        </dl>
      </section>
      <div className="grid gap-6 sm:grid-cols-2">
        <section className="rounded-[1.5rem] bg-white p-6 ring-1 ring-border">
          <h2 className="font-display text-lg text-plum">{o.fulfilment_method === "pickup" ? "Pickup" : "Delivery"}</h2>
          {addr && <p className="mt-2 text-sm">{addr.street}, {addr.city}, {addr.state}{addr.landmark ? ` (near ${addr.landmark})` : ""}</p>}
          {o.delivery_date && <p className="mt-2 text-sm">Scheduled {formatDate(o.delivery_date)}</p>}
          <p className="mt-2 text-sm text-ink-muted">Payment: {humanize(o.payment_method)}</p>
        </section>
        <section className="rounded-[1.5rem] bg-white p-6 ring-1 ring-border">
          <h2 className="font-display text-lg text-plum">Timeline</h2>
          <ol className="mt-3 space-y-2 text-sm">{history.map((h, n) => <li key={n} className="flex justify-between gap-3"><span>{humanize(h.to_status)}</span><span className="text-ink-muted">{formatDateTime(h.created_at)}</span></li>)}</ol>
        </section>
      </div>
      <p className="text-sm text-ink-muted">Need help with this order? <Link href="/contact" className="underline">Contact us</Link> and quote {o.order_number}.</p>
    </div>
  );
}
