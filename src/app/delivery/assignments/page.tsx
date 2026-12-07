import Link from "next/link";
import { MapPin, Clock, ChevronRight } from "lucide-react";
import { myDeliveries } from "@/lib/delivery";
import { formatDate, lagosToday } from "@/lib/utils";
import { StatusBadge } from "@/components/common/status-badge";

export default async function DeliveryHome({ searchParams }: PageProps<"/delivery/assignments">) {
  const sp = await searchParams;
  const showDone = sp.done === "1";
  const list = await myDeliveries(showDone);
  const today = lagosToday();
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-3xl">{showDone ? "All my deliveries" : "My deliveries"}</h1>
        <Link className="text-sm font-semibold text-plum underline" href={showDone ? "/delivery/assignments" : "/delivery/assignments?done=1"}>{showDone ? "Active only" : "Include completed"}</Link>
      </div>
      {list.length === 0 && <p className="rounded-2xl bg-white p-6 text-center text-ink-muted ring-1 ring-border">No deliveries assigned right now.</p>}
      <ul className="space-y-3">
        {list.map((d) => (
          <li key={d.delivery_id}>
            <Link href={`/delivery/assignments/${d.delivery_id}`} className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-border active:bg-blush">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><span className="font-semibold text-plum">{d.order_number}</span><StatusBadge status={d.status} /></div>
                <p className="mt-1 truncate text-sm"><MapPin className="mr-1 inline size-3.5" aria-hidden />{d.address ? `${d.address.street}, ${d.address.city}` : "Pickup"}</p>
                <p className="text-xs text-ink-muted"><Clock className="mr-1 inline size-3" aria-hidden />{d.scheduled_date ? (d.scheduled_date === today ? "Today" : formatDate(d.scheduled_date)) : "Unscheduled"}{d.slot_label ? ` · ${d.slot_label}` : ""}</p>
              </div>
              <ChevronRight className="size-5 text-ink-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
