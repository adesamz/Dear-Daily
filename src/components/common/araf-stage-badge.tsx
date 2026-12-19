import { Badge } from "@/components/ui/badge";
import { arafListLabel } from "@/lib/payments/araf/tracker";

/** "Awaiting Pay with ARAF · Submitted" (and so on) for an order list row; nothing when there is no ARAF status. */
export function ArafStageBadge({ status }: { status: string | null | undefined }) {
  const shown = arafListLabel(status);
  if (!shown) return null;
  return <Badge tone={shown.tone}>{shown.label}</Badge>;
}
