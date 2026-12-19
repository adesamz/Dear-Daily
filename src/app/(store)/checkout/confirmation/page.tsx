import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { CheckCircle2, Hourglass, XCircle } from "lucide-react";
import { loadCustomerOrder } from "@/lib/order-access";
import { verifyAndApply } from "@/lib/payments/service";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatDate } from "@/lib/utils";
import { OrderSummaryCard } from "@/components/store/order-summary";
import { Button } from "@/components/ui/button";
import { AutoRefresh } from "@/components/store/auto-refresh";
import { ArafTracker } from "@/components/store/araf-tracker";

export const metadata: Metadata = { title: "Order confirmation", robots: { index: false } };
type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

async function Body({ searchParams }: { searchParams: Promise<SP> }) {
  await connection();
  const sp = await searchParams;
  let order = await loadCustomerOrder(one(sp.order), one(sp.t) || null);
  if (!order) return <p className="text-ink-muted">We couldn&apos;t find that order. <Link className="underline" href="/track-order">Track an order</Link></p>;

  // On return from a provider, verify server-to-server (the redirect itself is never trusted).
  const ref = one(sp.ref) || one(sp.reference) || one(sp.tx_ref);
  if (ref && order.payment_status !== "paid") {
    const { data: pay } = await createAdminClient().from("payments").select("order_id").eq("reference", ref).maybeSingle();
    if (pay?.order_id === order.id) {
      await verifyAndApply(ref, "return");
      order = (await loadCustomerOrder(order.order_number, order.tracking_token))!;
    }
  }
  const paid = order.payment_status === "paid" || order.payment_status === "partially_refunded";
  const failed = order.payment_status === "failed" || order.fulfilment_status === "cancelled";
  const paymentUrl = `/checkout/payment?order=${order.order_number}&t=${order.tracking_token}`;
  // Pay with ARAF status for this order (the order itself is already authorised above).
  const arafStatus = order.payment_method === "araf"
    ? (await createAdminClient().from("araf_checkout_sessions").select("status").eq("order_id", order.id).neq("status", "initiated").order("created_at", { ascending: false }).limit(1).maybeSingle()).data?.status ?? null
    : null;

  return (
    <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr] lg:items-start">
      <div className="rounded-[2rem] bg-white p-8 ring-1 ring-border sm:p-10">
        {paid ? (
          <>
            <CheckCircle2 className="size-12 text-sage" aria-hidden />
            <h1 className="display-md mt-5">Thank you, {order.full_name.split(" ")[0]}!</h1>
            <p className="mt-3 text-lg text-charcoal/80">Your payment is confirmed and order <strong>{order.order_number}</strong> is being prepared. A receipt is on its way to {order.email}.</p>
            {order.delivery_date && <p className="mt-3 text-ink-muted">Scheduled delivery: {formatDate(order.delivery_date)}</p>}
          </>
        ) : failed ? (
          <>
            <XCircle className="size-12 text-[var(--color-danger)]" aria-hidden />
            <h1 className="display-md mt-5">{order.fulfilment_status === "cancelled" ? "This order was cancelled" : "Payment wasn't completed"}</h1>
            <p className="mt-3 text-charcoal/80">No payment has been confirmed for order {order.order_number}.</p>
            {order.fulfilment_status !== "cancelled" && <Button asChild className="mt-6"><Link href={paymentUrl}>Try again</Link></Button>}
          </>
        ) : (
          <>
            <Hourglass className="size-12 text-berry" aria-hidden />
            <h1 className="display-md mt-5">Order received — awaiting payment confirmation</h1>
            <p className="mt-3 text-charcoal/80">
              Order <strong>{order.order_number}</strong> is reserved. {order.payment_method === "bank_transfer"
                ? "We'll confirm it once your transfer arrives in our account."
                : order.payment_method === "araf"
                  ? "Your order was submitted to Pay with ARAF. Approval alone doesn't confirm the order — it's confirmed once Pay with ARAF settles the payment."
                  : "We're confirming your payment with the provider. This page refreshes automatically."}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button asChild variant="outline"><Link href={paymentUrl}>Payment options</Link></Button>
            </div>
            {order.payment_method === "araf" && <ArafTracker status={arafStatus} />}
            {order.payment_method !== "bank_transfer" && <AutoRefresh seconds={8} max={8} />}
          </>
        )}
        <div className="mt-8 flex flex-wrap gap-3 border-t border-border pt-6">
          <Button asChild variant="ghost"><Link href={`/track-order?order=${order.order_number}&t=${order.tracking_token}`}>Track this order</Link></Button>
          <Button asChild variant="ghost"><Link href="/shop">Continue shopping</Link></Button>
        </div>
      </div>
      <OrderSummaryCard order={order} />
    </div>
  );
}

export default function ConfirmationPage({ searchParams }: PageProps<"/checkout/confirmation">) {
  return (
    <div className="container-page py-10 sm:py-14">
      <Suspense fallback={<p className="text-ink-muted">Confirming your order…</p>}><Body searchParams={searchParams} /></Suspense>
    </div>
  );
}
