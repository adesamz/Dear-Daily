import Link from "next/link";
import { notFound } from "next/navigation";
import { Phone, MessageCircle, Navigation } from "lucide-react";
import { myDeliveries } from "@/lib/delivery";
import { formatDate } from "@/lib/utils";
import { StatusBadge } from "@/components/common/status-badge";
import { CourierActions } from "@/components/delivery/courier-actions";
import { Button } from "@/components/ui/button";

export default async function DeliveryDetail({ params }: PageProps<"/delivery/assignments/[id]">) {
  const { id } = await params;
  const d = (await myDeliveries(true)).find((x) => x.delivery_id === id);
  if (!d) notFound();
  const addr = d.address ? `${d.address.street}, ${d.address.city}, ${d.address.state}` : null;
  const wa = d.phone.replace(/[^\d]/g, "");
  return (
    <div className="space-y-5">
      <Link href="/delivery/assignments" className="text-sm text-ink-muted">← Back</Link>
      <div className="flex items-center gap-2"><h1 className="font-display text-3xl">{d.order_number}</h1><StatusBadge status={d.status} /></div>
      <section className="space-y-2 rounded-2xl bg-white p-5 ring-1 ring-border">
        <p className="text-lg font-semibold text-plum">{d.recipient}</p>
        {addr && <p>{addr}{d.address?.landmark ? ` · near ${d.address.landmark}` : ""}</p>}
        {d.scheduled_date && <p className="text-sm text-ink-muted">{formatDate(d.scheduled_date)}{d.slot_label ? ` · ${d.slot_label}` : ""}</p>}
        {d.instructions && <p className="rounded-xl bg-cream p-3 text-sm"><strong>Instructions:</strong> {d.instructions}</p>}
        <div className="grid grid-cols-3 gap-2 pt-2">
          <Button asChild variant="outline" size="sm"><a href={`tel:${d.phone}`}><Phone /> Call</a></Button>
          <Button asChild variant="outline" size="sm"><a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer"><MessageCircle /> WhatsApp</a></Button>
          {addr && <Button asChild variant="outline" size="sm"><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`} target="_blank" rel="noopener noreferrer"><Navigation /> Map</a></Button>}
        </div>
      </section>
      <section className="rounded-2xl bg-white p-5 ring-1 ring-border">
        <h2 className="font-display text-lg text-plum">Items</h2>
        <ul className="mt-2 space-y-1 text-sm">{(d.items ?? []).map((i, n) => <li key={n}>{i.quantity} × {i.name} · {i.variant}</li>)}</ul>
      </section>
      <CourierActions deliveryId={d.delivery_id} status={d.status} fulfilmentStatus={d.fulfilment_status} />
    </div>
  );
}
