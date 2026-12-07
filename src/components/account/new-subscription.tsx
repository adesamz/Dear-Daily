"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createSubscriptionAction } from "@/app/actions/account";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";

export function NewSubscription({ options, addresses }: { options: { variant_id: string; label: string; price_minor: number }[]; addresses: { id: string; label: string; street: string; city: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [qty, setQty] = useState<Record<string, number>>({});
  const [frequency, setFrequency] = useState<"weekly" | "biweekly" | "monthly">("weekly");
  const [address, setAddress] = useState(addresses[0]?.id ?? "");
  const [tomorrow] = useState(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  const [date, setDate] = useState(tomorrow);
  const items = Object.entries(qty).filter(([, q]) => q > 0).map(([variant_id, quantity]) => ({ variant_id, quantity }));
  const est = items.reduce((s, i) => s + (options.find((o) => o.variant_id === i.variant_id)?.price_minor ?? 0) * i.quantity, 0);

  if (!addresses.length) return <p className="rounded-[1.5rem] bg-white p-6 text-sm ring-1 ring-border">Add a <Link className="underline" href="/account/addresses">delivery address</Link> to start a subscription.</p>;
  return (
    <section className="rounded-[1.5rem] bg-white p-6 ring-1 ring-border">
      <h2 className="font-display text-xl text-plum">Start a subscription</h2>
      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <div><label className="label" htmlFor="ns-f">How often</label><select id="ns-f" className="field" value={frequency} onChange={(e) => setFrequency(e.target.value as typeof frequency)}><option value="weekly">Weekly</option><option value="biweekly">Every 2 weeks</option><option value="monthly">Monthly</option></select></div>
        <div><label className="label" htmlFor="ns-d">First delivery</label><input id="ns-d" type="date" min={tomorrow} className="field" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div><label className="label" htmlFor="ns-a">Deliver to</label><select id="ns-a" className="field" value={address} onChange={(e) => setAddress(e.target.value)}>{addresses.map((a) => <option key={a.id} value={a.id}>{a.label} — {a.street}</option>)}</select></div>
      </div>
      <fieldset className="mt-6">
        <legend className="label">Items</legend>
        <ul className="divide-y divide-border">
          {options.map((o) => (
            <li key={o.variant_id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span>{o.label} <span className="text-ink-muted">· {formatMoney(o.price_minor)}</span></span>
              <input type="number" min={0} max={50} aria-label={`${o.label} quantity`} className="field !w-20 !py-1.5" value={qty[o.variant_id] ?? 0} onChange={(e) => setQty((q) => ({ ...q, [o.variant_id]: Math.max(0, Math.min(50, Number(e.target.value) || 0)) }))} />
            </li>
          ))}
        </ul>
      </fieldset>
      <p className="mt-4 text-sm text-ink-muted">Estimated per delivery: {formatMoney(est)} plus delivery. Prices are confirmed when each order is placed.</p>
      <Button className="mt-4" disabled={pending || !items.length || !address} onClick={() => start(async () => {
        const res = await createSubscriptionAction({ frequency, start_date: date, address_id: address, items });
        if (res) (res.ok ? toast.success : toast.error)(res.message);
        if (res?.ok) { setQty({}); router.refresh(); }
      })}>{pending ? "Creating…" : "Create subscription"}</Button>
    </section>
  );
}
