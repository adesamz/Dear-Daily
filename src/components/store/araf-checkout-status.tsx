import type { ArafCheckoutView } from "@/lib/payments/araf/customer-status";

export function ArafCheckoutStatus({ view }: { view: ArafCheckoutView }) {
  return (
    <section className="rounded-[1.5rem] bg-white p-6 ring-1 ring-border" aria-labelledby="araf-status-heading">
      <h2 id="araf-status-heading" className="font-display text-lg text-plum">Pay with ARAF</h2>
      <dl className="mt-3 space-y-2 text-sm">
        <div className="flex justify-between gap-3"><dt className="text-ink-muted">Checkout</dt><dd>{view.checkoutLabel}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-ink-muted">Financing</dt><dd>{view.financingLabel}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-ink-muted">Payment</dt><dd>{view.paymentLabel}</dd></div>
      </dl>
      <p className="mt-3 text-sm text-ink-muted">{view.notice}</p>
      {view.checkoutUrl && (
        <a href={view.checkoutUrl} rel="noopener" className="mt-4 inline-block text-sm font-medium underline">Continue to Pay with ARAF</a>
      )}
    </section>
  );
}
