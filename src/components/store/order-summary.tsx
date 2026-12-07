import Image from "next/image";
import { formatMoney } from "@/lib/money";
import type { CustomerOrder } from "@/lib/order-access";

export function OrderSummaryCard({ order }: { order: CustomerOrder }) {
  return (
    <div className="rounded-[2rem] bg-white p-6 ring-1 ring-border">
      <h2 className="font-display text-xl text-plum">Order {order.order_number}</h2>
      <ul className="mt-4 divide-y divide-border">
        {order.items.map((i, n) => (
          <li key={n} className="flex items-center gap-3 py-3 text-sm">
            <span className="relative size-12 shrink-0 overflow-hidden rounded-xl bg-blush">{i.image_url && <Image src={i.image_url} alt="" fill sizes="48px" className="object-cover" />}</span>
            <span className="flex-1"><span className="block font-semibold text-plum">{i.product_name}</span><span className="text-ink-muted">{i.variant_name} × {i.quantity}</span></span>
            <span className="tabular-nums">{formatMoney(i.line_total_minor)}</span>
          </li>
        ))}
      </ul>
      <dl className="mt-3 space-y-1.5 border-t border-border pt-3 text-sm">
        <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatMoney(order.subtotal_minor)}</dd></div>
        {order.discount_minor > 0 && <div className="flex justify-between"><dt>Discount</dt><dd>−{formatMoney(order.discount_minor)}</dd></div>}
        <div className="flex justify-between"><dt>{order.fulfilment_method === "pickup" ? "Pickup" : "Delivery"}</dt><dd>{order.delivery_fee_minor ? formatMoney(order.delivery_fee_minor) : "Free"}</dd></div>
        {order.tax_minor > 0 && <div className="flex justify-between"><dt>Tax</dt><dd>{formatMoney(order.tax_minor)}</dd></div>}
        <div className="flex justify-between pt-1 text-base font-semibold text-plum"><dt>Total</dt><dd>{formatMoney(order.total_minor)}</dd></div>
      </dl>
    </div>
  );
}
