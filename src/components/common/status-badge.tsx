import { Badge } from "@/components/ui/badge";
import { humanize } from "@/lib/utils";

const TONES: Record<string, "sage" | "warning" | "danger" | "neutral" | "berry" | "plum" | "pistachio"> = {
  published: "sage", paid: "sage", delivered: "sage", confirmed: "sage", success: "sage", active: "sage", settled: "sage", completed: "sage", approved: "sage", succeeded: "sage", processed: "sage", available: "sage",
  pending: "warning", pending_payment: "warning", unpaid: "warning", preparing: "pistachio", ready: "pistachio", ready_for_pickup: "pistachio", out_for_delivery: "berry", assigned: "pistachio", collected: "berry", paused: "warning", initiated: "warning", processing: "warning", requested: "warning", under_review: "warning", submitted: "warning", quarantined: "warning", draft: "neutral",
  failed: "danger", cancelled: "danger", refunded: "neutral", partially_refunded: "neutral", amount_mismatch: "danger", declined: "danger", expired: "danger", delivery_failed: "danger", returned: "danger", rejected: "danger", dead: "danger", archived: "neutral", depleted: "neutral", disposed: "neutral",
};

export function StatusBadge({ status }: { status: string | null | undefined }) {
  if (!status) return null;
  return <Badge tone={TONES[status] ?? "neutral"}>{humanize(status)}</Badge>;
}
