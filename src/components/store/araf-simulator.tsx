"use client";

import { useState } from "react";
import { runArafScenario } from "@/app/actions/araf-simulator";
import { Button } from "@/components/ui/button";

const SCENARIOS = [
  { id: "approve_and_settle", label: "Approve & settle", help: "Financing approved and ARAF settles the full amount → order is paid." },
  { id: "approve_only", label: "Approve (no settlement yet)", help: "Approval only. The order must stay unpaid." },
  { id: "settle_wrong_amount", label: "Settle wrong amount", help: "Settlement amount differs from the order → flagged for reconciliation, order not released." },
  { id: "decline", label: "Decline", help: "Application declined → customer can choose another payment method." },
  { id: "cancel", label: "Customer cancels", help: "Customer abandons the ARAF journey." },
  { id: "expire", label: "Session expires", help: "Session times out." },
];

export function ArafSimulatorPanel({ sessionId, returnUrl, cancelUrl }: { sessionId: string; returnUrl: string; cancelUrl: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; message: string; final?: string } | null>(null);
  async function run(id: string) {
    setBusy(id);
    setResult(await runArafScenario(sessionId, id));
    setBusy(null);
  }
  return (
    <div className="space-y-6">
      <ul className="grid gap-3 sm:grid-cols-2">
        {SCENARIOS.map((s) => (
          <li key={s.id} className="rounded-2xl border border-border-strong bg-white p-4">
            <Button className="w-full" variant={s.id === "approve_and_settle" ? "primary" : "outline"} disabled={Boolean(busy) || Boolean(result?.ok)} onClick={() => run(s.id)}>
              {busy === s.id ? "Sending signed events…" : s.label}
            </Button>
            <p className="mt-2 text-xs text-ink-muted">{s.help}</p>
          </li>
        ))}
      </ul>
      {result && (
        <div role="status" className="rounded-2xl bg-cream p-4 text-sm">
          <p><strong>Webhook log:</strong> <code className="break-all">{result.message}</code></p>
          {result.final && <p className="mt-1"><strong>Session status:</strong> {result.final}</p>}
          <div className="mt-4 flex flex-wrap gap-3">
            <Button asChild><a href={returnUrl}>Return to store</a></Button>
            <Button asChild variant="ghost"><a href={cancelUrl}>Back to payment options</a></Button>
          </div>
        </div>
      )}
    </div>
  );
}
