import Image from "next/image";
import Link from "next/link";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { StatusBadge } from "@/components/common/status-badge";
import { ArafStageBadge } from "@/components/common/araf-stage-badge";
import type { OrderRow } from "@/lib/account";

export function OrderList({ orders }: { orders: OrderRow[] }) {
  if (!orders.length) return <div className="rounded-[1.5rem] bg-white p-10 text-center ring-1 ring-border"><p className="text-ink-muted">No orders yet.</p><Link href="/shop" className="mt-3 inline-block font-semibold text-plum underline">Start shopping</Link></div>;
  return (
    <ul className="space-y-4">
      {orders.map((o) => (
        <li key={o.id}>
          <Link href={`/account/orders/${o.order_number}`} className="flex flex-wrap items-center gap-4 rounded-[1.5rem] bg-white p-5 ring-1 ring-border transition hover:ring-plum">
            <div className="flex -space-x-3">
              {o.order_items.slice(0, 3).map((i, n) => (
                <span key={n} className="relative size-12 overflow-hidden rounded-xl bg-blush ring-2 ring-white">{i.image_url && <Image src={i.image_url} alt="" fill sizes="48px" className="object-cover" />}</span>
              ))}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-plum">{o.order_number}</p>
              <p className="text-sm text-ink-muted">{formatDate(o.placed_at)} · {o.order_items.reduce((n, i) => n + i.quantity, 0)} items</p>
            </div>
            <div className="flex flex-wrap items-center gap-2"><ArafStageBadge status={o.araf_status} /><StatusBadge status={o.payment_status} /><StatusBadge status={o.fulfilment_status} /></div>
            <p className="w-24 text-right font-semibold tabular-nums">{formatMoney(o.total_minor)}</p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
