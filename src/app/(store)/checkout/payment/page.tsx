import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Clock, Landmark, AlertTriangle } from "lucide-react";
import { loadCustomerOrder } from "@/lib/order-access";
import { getPaymentMethods, getSiteSettings } from "@/lib/catalogue";
import { createAdminClient } from "@/lib/supabase/admin";
import { providerReady } from "@/lib/payments/service";
import type { ProviderId } from "@/lib/payments/types";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/utils";
import { OrderSummaryCard } from "@/components/store/order-summary";
import { ReceiptUpload, RetryPayment } from "@/components/store/payment-options";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Complete payment", robots: { index: false } };

const ARAF_CUSTOMER_PORTAL_URL = "https://pay-with-araf-customer-portal-xvdj.vercel.app";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

async function PaymentBody({ searchParams }: { searchParams: Promise<SP> }) {
  await connection();
  const sp = await searchParams;
  const order = await loadCustomerOrder(one(sp.order), one(sp.t) || null);
  if (!order) {
    return <div className="rounded-[2rem] bg-white p-10 text-center ring-1 ring-border"><p className="font-display text-2xl text-plum">We couldn&apos;t find that order</p><p className="mt-2 text-ink-muted">Use the link in your confirmation email, or <Link className="underline" href="/track-order">track your order</Link>.</p></div>;
  }
  const confirmationUrl = `/checkout/confirmation?order=${order.order_number}&t=${order.tracking_token}`;
  if (order.payment_status === "paid" || order.payment_status === "partially_refunded") {
    return <div className="rounded-[2rem] bg-white p-10 text-center ring-1 ring-border"><p className="font-display text-2xl text-plum">This order is paid</p><Button asChild className="mt-6"><Link href={confirmationUrl}>View order</Link></Button></div>;
  }
  const expired = order.fulfilment_status === "cancelled" || (order.reservation_expires_at !== null && new Date(order.reservation_expires_at) < new Date());
  const [settings, methods] = await Promise.all([getSiteSettings(), getPaymentMethods()]);
  const db = createAdminClient();
  const [{ data: bankPayment }, { data: arafEligible }] = await Promise.all([
    db.from("payments").select("reference, status, receipt_path, amount_minor").eq("order_id", order.id).eq("provider", "bank_transfer").in("status", ["initiated", "pending"]).maybeSingle(),
    db.rpc("araf_order_eligible", { p_order_id: order.id }),
  ]);
  const available = methods
    .filter((m) => providerReady(m.id as ProviderId) && (m.id !== "araf" || settings.araf.display))
    .map((m) => ({
      id: m.id as ProviderId,
      name: m.display_name,
      disabledReason:
        m.id === "araf" && !arafEligible ? "Not eligible for this order"
        : m.min_order_minor !== null && order.total_minor < m.min_order_minor ? `Minimum ${formatMoney(m.min_order_minor)}`
        : m.max_order_minor !== null && order.total_minor > m.max_order_minor ? `Maximum ${formatMoney(m.max_order_minor)}`
        : undefined,
    }));
  const error = one(sp.error);
  const bank = settings.bank_transfer;

  return (
    <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr] lg:items-start">
      <div className="space-y-6">
        {error && <p role="alert" className="flex gap-2 rounded-2xl bg-[#fde8e6] p-4 text-sm text-[var(--color-danger)]"><AlertTriangle className="size-4 shrink-0" />{error}</p>}
        {expired ? (
          <div className="rounded-[2rem] bg-white p-8 ring-1 ring-border">
            <h2 className="font-display text-2xl text-plum">This order has expired</h2>
            <p className="mt-2 text-ink-muted">We held your items for a limited time and released them because payment wasn&apos;t completed. You haven&apos;t been charged. If you made a transfer, please contact us with your order number.</p>
            <Button asChild className="mt-6"><Link href="/shop">Shop again</Link></Button>
          </div>
        ) : (
          <>
            {order.payment_method === "bank_transfer" && bankPayment && (
              <section className="rounded-[2rem] bg-white p-6 ring-1 ring-border sm:p-8" aria-labelledby="bank-h">
                <h2 id="bank-h" className="flex items-center gap-2 font-display text-2xl text-plum"><Landmark className="size-6" aria-hidden /> Pay by bank transfer</h2>
                {bank.account_number ? (
                  <dl className="mt-6 grid gap-4 rounded-2xl bg-cream p-5 sm:grid-cols-2">
                    <div><dt className="text-xs uppercase tracking-wider text-ink-muted">Amount</dt><dd className="font-display text-2xl text-plum">{formatMoney(bankPayment.amount_minor)}</dd></div>
                    <div><dt className="text-xs uppercase tracking-wider text-ink-muted">Reference (use as narration)</dt><dd className="font-mono text-lg font-semibold text-plum">{bankPayment.reference}</dd></div>
                    <div><dt className="text-xs uppercase tracking-wider text-ink-muted">Bank</dt><dd className="font-semibold">{bank.bank_name}</dd></div>
                    <div><dt className="text-xs uppercase tracking-wider text-ink-muted">Account number</dt><dd className="font-mono text-lg font-semibold">{bank.account_number}</dd></div>
                    <div className="sm:col-span-2"><dt className="text-xs uppercase tracking-wider text-ink-muted">Account name</dt><dd className="font-semibold">{bank.account_name}</dd></div>
                  </dl>
                ) : (
                  <p className="mt-4 rounded-xl bg-[#fdf1d8] p-4 text-sm">Bank details are being updated. Please contact us before transferring.</p>
                )}
                {bank.instructions && <p className="mt-4 text-sm text-charcoal/80">{bank.instructions}</p>}
                {order.reservation_expires_at && <p className="mt-4 flex items-center gap-2 text-sm text-ink-muted"><Clock className="size-4" aria-hidden /> Items held until {formatDateTime(order.reservation_expires_at)}</p>}
                <div className="mt-6 border-t border-border pt-6">
                  {bankPayment.receipt_path ? (
                    <p className="rounded-xl bg-sage-100 p-4 text-sm text-[var(--color-success)]">Receipt received — we&apos;re verifying your transfer. You&apos;ll get an email once it&apos;s confirmed.</p>
                  ) : (
                    <ReceiptUpload orderNumber={order.order_number} token={order.tracking_token} />
                  )}
                </div>
              </section>
            )}
            <section className="rounded-[2rem] bg-white p-6 ring-1 ring-border sm:p-8" aria-labelledby="retry-h">
              <h2 id="retry-h" className="font-display text-xl text-plum">{order.payment_method === "bank_transfer" ? "Prefer to pay another way?" : "Complete your payment"}</h2>
              <p className="mt-2 text-sm text-ink-muted">Your total is {formatMoney(order.total_minor)}. Each attempt uses a fresh, secure payment session.</p>
              <div className="mt-5"><RetryPayment orderNumber={order.order_number} token={order.tracking_token} methods={available} current={order.payment_method} /></div>
              {available.some((m) => m.id === "araf") && <p className="mt-4 text-xs text-ink-muted">{settings.araf.disclosure}</p>}
            </section>
            {settings.araf.display && (
              <section className="rounded-[2rem] border border-border bg-white p-6 sm:p-8" aria-labelledby="araf-account-h">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Pay with ARAF customer portal</p>
                <h2 id="araf-account-h" className="mt-2 font-display text-xl text-plum">Already have an account, or new to ARAF?</h2>
                <p className="mt-2 text-sm text-ink-muted">You can preview the existing customer sign-in and registration pages. This is an account-page handoff only; your Dear &amp; Daily order has not yet been transferred into an ARAF checkout session.</p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <a href={`${ARAF_CUSTOMER_PORTAL_URL}/account/login`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-full border border-border px-5 py-2 text-sm font-semibold text-plum hover:bg-cream">Customer sign in</a>
                  <a href={`${ARAF_CUSTOMER_PORTAL_URL}/account/register`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-full bg-plum px-5 py-2 text-sm font-semibold text-white hover:opacity-90">Create account</a>
                </div>
                <p className="mt-4 rounded-xl bg-[#fdf1d8] p-3 text-xs leading-relaxed text-charcoal">Important: the linked ARAF account forms are currently demo-only. Do not enter real passwords, BVNs, bank details or other sensitive personal information. Secure order/session integration will be completed in the backend phase.</p>
              </section>
            )}
          </>
        )}
      </div>
      <OrderSummaryCard order={order} />
    </div>
  );
}

export default function PaymentPage({ searchParams }: PageProps<"/checkout/payment">) {
  return (
    <div className="container-page py-10 sm:py-14">
      <h1 className="display-lg mb-10">Payment</h1>
      <Suspense fallback={<p className="text-ink-muted">Loading your order…</p>}><PaymentBody searchParams={searchParams} /></Suspense>
    </div>
  );
}
