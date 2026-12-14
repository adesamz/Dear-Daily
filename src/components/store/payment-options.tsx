"use client";

import { useActionState, useState } from "react";
import { retryPaymentAction, uploadReceiptAction } from "@/app/actions/checkout";
import { Button } from "@/components/ui/button";
import type { ProviderId } from "@/lib/payments/types";

export function RetryPayment({ orderNumber, token, methods, current }: { orderNumber: string; token: string; methods: { id: ProviderId; name: string; disabledReason?: string }[]; current: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [arafBvn, setArafBvn] = useState("");
  async function go(id: ProviderId) {
    if (id === "araf" && !/^\d{11}$/.test(arafBvn)) {
      setError("Enter an 11-digit ARAF sandbox test BVN. Real BVNs are not accepted here.");
      return;
    }
    setBusy(id);
    setError(null);
    const res = await retryPaymentAction(orderNumber, token, id, id === "araf" ? arafBvn : undefined);
    if (res.ok && res.redirect) window.location.assign(res.redirect);
    else {
      setError(res.error ?? "Couldn't start payment.");
      if (id === "araf") setArafBvn("");
      setBusy(null);
    }
  }
  return (
    <div className="space-y-3">
      {methods.some((m) => m.id === "araf") && (
        <label className="block space-y-1 text-sm font-medium text-plum" htmlFor="retry-araf-bvn">
          <span>ARAF sandbox test BVN (required for ARAF)</span>
          <input
            id="retry-araf-bvn"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={11}
            placeholder="e.g. 22200000001"
            value={arafBvn}
            onChange={(event) => setArafBvn(event.target.value.replace(/\D/g, "").slice(0, 11))}
            className="field w-full"
          />
          <span className="block text-xs font-normal text-ink-muted">Sandbox synthetic BVNs only. Example 22200000001 uses DOB 1990-04-12 at ARAF. Never enter a real BVN.</span>
        </label>
      )}
      <div className="flex flex-wrap gap-3">
        {methods.map((m) => (
          <Button key={m.id} variant={m.id === current ? "primary" : "outline"} disabled={Boolean(busy) || Boolean(m.disabledReason)} onClick={() => go(m.id)} title={m.disabledReason}>
            {busy === m.id ? "Starting..." : m.id === current ? `Pay with ${m.name}` : `Use ${m.name}`}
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
