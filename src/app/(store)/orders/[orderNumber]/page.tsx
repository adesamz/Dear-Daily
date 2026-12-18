import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { CheckCircle2, Clock3, AlertCircle } from "lucide-react";
import { loadCustomerOrder } from "@/lib/order-access";
import { OrderSummaryCard } from "@/components/store/order-summary";
import { Button } from "@/components/ui/button";
import { AutoRefresh } from "@/components/store/auto-refresh";

export const instant = false;

export const metadata: Metadata = {
  title: "Your order",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
type Props = {
  params: Promise<{ orderNumber: string }>;
  searchParams: SearchParams;
};

const one = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : "";

export default async function OrderPage({ params, searchParams }: Props) {
  await connection();
  const [{ orderNumber }, query] = await Promise.all([params, searchParams]);
  const order = await loadCustomerOrder(orderNumber, one(query.t) || null);

  if (!order) {
    return (
      <div className="container-page max-w-2xl py-16">
        <section className="rounded-[2rem] bg-white p-8 text-center ring-1 ring-border sm:p-10">
          <h1 className="display-md">We couldn&apos;t find that order</h1>
          <p className="mt-3 text-ink-muted">
            Open the secure order link from your Dear &amp; Daily confirmation, or track your order.
          </p>
          <Button asChild className="mt-6"><Link href="/track-order">Track an order</Link></Button>
        </section>
      </div>
    );
  }

  const paid = order.payment_status === "paid" || order.payment_status === "partially_refunded";
  const cancelled = order.fulfilment_status === "cancelled";
  const paymentUrl = `/checkout/payment?order=${encodeURIComponent(order.order_number)}&t=${encodeURIComponent(order.tracking_token)}`;
  const confirmationUrl = `/checkout/confirmation?order=${encodeURIComponent(order.order_number)}&t=${encodeURIComponent(order.tracking_token)}`;
  const wasCancelledAtProvider = one(query.cancelled) === "1";

  return (
    <div className="container-page py-10 sm:py-14">
      <div className="mb-8">
        <p className="eyebrow">Dear &amp; Daily · Order details</p>
        <h1 className="display-lg mt-3">Order {order.order_number}</h1>
        <p className="mt-2 text-sm text-ink-muted">A secure overview of your order and payment status.</p>
      </div>
      <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-start">
        <section className="rounded-[2rem] bg-white p-7 ring-1 ring-border sm:p-9">
          {paid ? (
            <>
              <CheckCircle2 className="size-11 text-sage" aria-hidden />
              <h2 className="display-md mt-5">Payment confirmed</h2>
              <p className="mt-3 text-charcoal/80">
                Thank you, {order.full_name.split(" ")[0]}. Your payment for this order has been confirmed.
              </p>
              <Button asChild className="mt-6"><Link href={confirmationUrl}>View confirmation</Link></Button>
            </>
          ) : cancelled ? (
            <>
              <AlertCircle className="size-11 text-[var(--color-danger)]" aria-hidden />
              <h2 className="display-md mt-5">This order was cancelled</h2>
              <p className="mt-3 text-charcoal/80">No payment has been confirmed for this order. Please contact our team if you need help.</p>
            </>
          ) : (
            <>
              <Clock3 className="size-11 text-berry" aria-hidden />
              <h2 className="display-md mt-5">Awaiting payment confirmation</h2>
              <p className="mt-3 text-charcoal/80">
                Your order is reserved. {order.payment_method === "araf"
                  ? "Complete the ARAF application and financing process. Your order will only be marked as paid after ARAF confirms settlement."
                  : "Complete your payment using the secure payment options for this order."}
              </p>
              {wasCancelledAtProvider && (
                <p className="mt-4 rounded-xl bg-cream p-4 text-sm text-charcoal">
                  You returned from the payment provider. You can continue with this order or choose another payment method.
                </p>
              )}
              <div className="mt-6 flex flex-wrap gap-3">
                <Button asChild><Link href={paymentUrl}>Payment options</Link></Button>
                <Button asChild variant="outline"><Link href={confirmationUrl}>Check order status</Link></Button>
              </div>
              {order.payment_method === "araf" && <AutoRefresh seconds={10} max={12} />}
            </>
          )}
          <div className="mt-8 border-t border-border pt-5">
            <p className="text-sm text-ink-muted">Need help with this order?</p>
            <Link className="mt-2 inline-block text-sm font-semibold text-plum underline underline-offset-4" href="/contact">
              Contact Dear &amp; Daily
            </Link>
          </div>
        </section>
        <OrderSummaryCard order={order} />
      </div>
    </div>
  );
}
