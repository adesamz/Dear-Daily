import { formatMoney, percentOff } from "@/lib/money";
import { cn } from "@/lib/utils";

export function Price({ amount, compareAt, className, size = "md" }: { amount: number; compareAt?: number | null; className?: string; size?: "sm" | "md" | "lg" }) {
  const off = percentOff(amount, compareAt);
  return (
    <span className={cn("inline-flex items-baseline gap-2", className)}>
      <span className={cn("font-semibold text-plum tabular-nums", size === "lg" && "text-2xl", size === "sm" && "text-sm")}>{formatMoney(amount)}</span>
      {off && compareAt ? (
        <>
          <span className="text-sm text-ink-muted line-through tabular-nums">
            <span className="sr-only">Was </span>
            {formatMoney(compareAt)}
          </span>
          <span className="text-xs font-semibold text-berry-700">{off}% off</span>
        </>
      ) : null}
    </span>
  );
}
