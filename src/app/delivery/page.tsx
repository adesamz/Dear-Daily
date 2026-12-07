import Link from "next/link";
import { myDeliveries } from "@/lib/delivery";
import { lagosToday } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export default async function DeliveryHome() {
  const list = await myDeliveries(false);
  const today = lagosToday();
  const todays = list.filter((d) => d.scheduled_date === today);
  const stats = [
    { label: "Today", value: todays.length },
    { label: "Out for delivery", value: list.filter((d) => d.status === "out_for_delivery").length },
    { label: "To collect", value: list.filter((d) => ["assigned", "pending"].includes(d.status)).length },
  ];
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl">Today&apos;s run</h1>
      <dl className="grid grid-cols-3 gap-3">
        {stats.map((s) => <div key={s.label} className="rounded-2xl bg-white p-4 text-center ring-1 ring-border"><dt className="text-xs text-ink-muted">{s.label}</dt><dd className="font-display text-3xl text-plum">{s.value}</dd></div>)}
      </dl>
      <Button asChild size="lg" className="w-full"><Link href="/delivery/assignments">View my assignments ({list.length})</Link></Button>
      <p className="text-center text-xs text-ink-muted">You only see deliveries assigned to you. Never hand over an order marked unpaid.</p>
    </div>
  );
}
