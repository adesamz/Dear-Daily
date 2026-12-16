"use client";

import { useActionState, useState } from "react";
import { retryPaymentAction, uploadReceiptAction } from "@/app/actions/checkout";
import { Button } from "@/components/ui/button";
import type { ProviderId } from "@/lib/payments/types";
import { ArafAccountLinks } from "@/components/store/araf-account-links";

export function RetryPayment({ orderNumber, token, methods, current }: { orderNumber: string; token: string; methods: { id: ProviderId; name: string; disabledReason?: string }[]; current: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function go(id: ProviderId) {
    setBusy(id);
    setError(null);
    const res = await retryPaymentAction(orderNumber, token, id);
    if (res.ok && res.redirect) window.location.assign(res.redirect);
    else {
      setError(res.error ?? "Couldn't start payment.");
      setBusy(null);
    }
  }
  return (
    <div className="space-y-3">
      {methods.some((m) => m.id === "araf") && (
        <div className="space-y-2"><p className="text-xs text-ink-muted">Continue to the Pay with ARAF customer portal to sign in or create an account. Return here to retry your payment. Complete any identity verification on ARAF, not on Dear & Daily.</p><ArafAccountLinks /></div>
      )}
      <div className="flex flex-wrap gap-3">
        {methods.map((m) => (
          <Button key={m.id} variant={m.id === current ? "primary" : "outline"} disabled={Boolean(busy) || Boolean(m.disabledReason)} onClick={() => go(m.id)} title={m.disabledReason}>
            {busy === m.id ? "Starting..." : m.id === "araf" ? "Continue to Pay with ARAF" : m.id === current ? `Pay with ${m.name}` : `Use ${m.name}`}
          </Button>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-[var(--color-danger)]">{error}</p>}
    </div>
  );
}

export function ReceiptUpload({ orderNumber, token }: { orderNumber: string; token: string }) {
  const [state, action, pending] = useActionState(uploadReceiptAction, null);
  if (state?.ok) return <p role="status" className="rounded-xl bg-sage-100 p-4 text-sm text-[var(--color-success)]">{state.message}</p>;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="order" value={orderNumber} />
      <input type="hidden" name="t" value={token} />
      <label htmlFor="receipt" className="label">Upload your transfer receipt (optional)</label>
      <input id="receipt" name="receipt" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-plum file:px-4 file:py-2 file:font-semibold file:text-white" />
      <p className="text-xs text-ink-muted">JPG, PNG, WEBP or PDF up to 5 MB. A receipt helps us match your transfer faster — your order is confirmed only once the funds arrive in our account.</p>
      <Button type="submit" variant="outline" disabled={pending}>{pending ? "Uploading…" : "Upload receipt"}</Button>
      {state && !state.ok && <p role="alert" className="text-sm text-[var(--color-danger)]">{state.message}</p>}
    </form>
  );
}
