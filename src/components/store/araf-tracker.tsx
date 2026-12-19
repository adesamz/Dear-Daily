import { ARAF_TRACKER_STAGES, arafTrackerStage } from "@/lib/payments/araf/tracker";

/**
 * Pay with ARAF status for an order: the three stages Pay with ARAF shows (Submitted, Approved, Failed), with the current one in green and bold.
 * Approval is not payment: the order is confirmed only once Pay with ARAF settles.
 */
export function ArafTracker({ status }: { status: string | null | undefined }) {
  const current = arafTrackerStage(status);
  if (!current) return null;
  return (
    <section aria-labelledby="araf-status" className="mt-6 rounded-2xl bg-cream-200/60 p-4">
      <h2 id="araf-status" className="text-sm font-semibold text-plum">Pay with ARAF status</h2>
      <ol className="mt-3 grid gap-2 sm:grid-cols-3" aria-label="Pay with ARAF status">
        {ARAF_TRACKER_STAGES.map(({ stage, label }) => {
          const active = stage === current;
          return (
            <li
              key={stage}
              aria-current={active ? "step" : undefined}
              className={
                active
                  ? "rounded-xl border-2 border-[var(--color-success)] bg-sage-100 px-3 py-2 text-sm font-bold text-[var(--color-success)]"
                  : "rounded-xl border border-border bg-white px-3 py-2 text-sm text-ink-muted"
              }
            >
              {active && <span aria-hidden>✓ </span>}
              {label}
              {active && <span className="sr-only"> (current stage)</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
