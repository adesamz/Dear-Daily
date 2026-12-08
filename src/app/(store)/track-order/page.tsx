import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { Check } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit } from "@/lib/rate-limit";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime, humanize, cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Track your order", description: "Check the status of your Dear and Daily order.", alternates: { canonical: "/track-order" } };

type Tracked = {
  order_number: string; placed_at: string; payment_status: string; fulfilment_status: string; fulfilment_method: string;
  delivery_date: string | null; total_minor: number; first_name: string;
  items: { name: string; variant: string; quantity: number; line_total_minor: number }[];
  history: { status: string; kind: string; at: string }[] | null;
};

const STEPS = ["pending_payment", "payment_confirmed", "preparing", "packed", "ready", "out_for_delivery", "delivered"];

async function Result({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const sp = await searchParams;
  const order = typeof sp.order === "string" ? sp.order.slice(0, 30) : "";
  const email = typeof sp.email === "string" ? sp.email.slice(0, 200) : "";
  const token = typeof sp.t === "string" ? sp.t.slice(0, 100) : "";
  if (!order) return null;
  try {
    await enforceRateLimit("track", 20, 10 * 60_000);
  } catch (e) {
    return <p role="alert" className="mt-8 text-[var(--color-danger)]">{(e as Error).message}</p>;
  }
  if (!email && !token) return <p role="alert" className="mt-8 text-[var(--color-danger)]">Please enter the email used for the order.</p>;
  const { data } = await createAdminClient().rpc("track_order", { p_order_number: order, p_email: email || null, p_token: token || null });
  const t = data as Tracked | null;
  if (!t) return <p role="alert" className="mt-8 rounded-2xl bg-white p-6 ring-1 ring-border">We couldn&apos;t find an order matching those details. Check the order number and email and try again.</p>;
  const steps = t.fulfilment_method === "pickup" ? STEPS.filter((s) => s !== "out_for_delivery") : STEPS;
  const current = ["ready_for_pickup", "ready_for_dispatch"].includes(t.fulfilment_status) ? "ready" : t.fulfilment_status === "failed_delivery" ? "out_for_delivery" : t.fulfilment_status;
  const idx = steps.indexOf(current);
  return (
    <section className="mt-10 rounded-[2rem] bg-white p-6 ring-1 ring-border sm:p-10" aria-labelledby="tr-h">
      <h2 id="tr-h" className="font-display text-2xl text-plum">Order {t.order_number}</h2>
      <p className="mt-1 text-sm text-ink-muted">Placed {formatDateTime(t.placed_at)} · {formatMoney(t.total_minor)} · Payment {humanize(t.payment_status)}</p>
      {["cancelled", "returned", "refunded"].includes(t.fulfilment_status) ? (
        <p className="mt-6 rounded-xl bg-[#fde8e6] p-4 text-[var(--color-danger)]">Status: {humanize(t.fulfilment_status)}. Contact us if you have questions.</p>
      ) : (
        <ol className="mt-8 grid gap-4 sm:grid-cols-7">
          {steps.map((s, i) => (
            <li key={s} className="flex items-center gap-3 sm:flex-col sm:text-center">
              <span className={cn("grid size-9 place-items-center rounded-full border-2", i <= idx ? "border-sage bg-sage text-white" : "border-border-strong text-ink-muted")} aria-hidden>{i <= idx ? <Check className="size-4" /> : i + 1}</span>
              <span className={cn("text-sm", i === idx ? "font-semibold text-plum" : "text-ink-muted")}>{s === "ready" ? (t.fulfilment_method === "pickup" ? "Ready for pickup" : "Ready") : humanize(s)}{i === idx && <span className="sr-only"> (current)</span>}</span>
            </li>
          ))}
        </ol>
      )}
      {t.delivery_date && <p className="mt-6 text-sm">Scheduled for <strong>{formatDate(t.delivery_date)}</strong></p>}
      <ul className="mt-6 divide-y divide-border border-t border-border text-sm">
        {(t.items ?? []).map((i, n) => <li key={n} className="flex justify-between py-2"><span>{i.name} · {i.variant} × {i.quantity}</span><span>{formatMoney(i.line_total_minor)}</span></li>)}
      </ul>
    </section>
  );
}

export default function TrackOrderPage({ searchParams }: PageProps<"/track-order">) {
  return (
    <div className="container-page max-w-3xl py-14">
      <p className="eyebrow">Where&apos;s my yoghurt?</p>
      <h1 className="display-lg mt-3">Track your order</h1>
      <form method="get" className="mt-8 grid gap-4 rounded-[2rem] bg-white p-6 ring-1 ring-border sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div><label htmlFor="t-order" className="label">Order number</label><input id="t-order" name="order" required placeholder="CUL-1001" className="field uppercase" /></div>
        <div><label htmlFor="t-email" className="label">Email</label><input id="t-email" name="email" type="email" required autoComplete="email" className="field" /></div>
        <Button type="submit">Track</Button>
      </form>
      <Suspense fallback={<p className="mt-8 text-ink-muted">Looking up your order…</p>}><Result searchParams={searchParams} /></Suspense>
    </div>
  );
}
