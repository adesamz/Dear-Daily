import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { FlaskConical } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { arafAvailable } from "@/lib/payments/araf";
import { env } from "@/lib/env";
import { formatMoney } from "@/lib/money";
import { ArafSimulatorPanel } from "@/components/store/araf-simulator";

export const metadata: Metadata = { title: "ARAF simulator (test mode)", robots: { index: false, follow: false } };

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  if (process.env.NODE_ENV === "production" || env().ARAF_MODE !== "simulator" || !arafAvailable()) {
    return <p className="rounded-2xl bg-[#fde8e6] p-6 text-[var(--color-danger)]">The ARAF simulator is disabled in this environment.</p>;
  }
  const sp = await searchParams;
  const sessionId = typeof sp.session === "string" && /^[0-9a-f-]{36}$/.test(sp.session) ? sp.session : null;
  if (!sessionId) return <p>Missing session.</p>;
  const { data: s } = await createAdminClient()
    .from("araf_checkout_sessions")
    .select("id, status, environment, orders(order_number, tracking_token, total_minor), payments(reference)")
    .eq("id", sessionId)
    .maybeSingle();
  if (!s || s.environment !== "sandbox") return <p>Simulator session not found.</p>;
  const order = s.orders as unknown as { order_number: string; tracking_token: string; total_minor: number };
  const ref = (s.payments as unknown as { reference: string }).reference;
  return (
    <>
      <dl className="mb-8 grid gap-4 rounded-2xl bg-white p-5 ring-1 ring-border sm:grid-cols-3">
        <div><dt className="text-xs uppercase text-ink-muted">Order</dt><dd className="font-semibold">{order.order_number}</dd></div>
        <div><dt className="text-xs uppercase text-ink-muted">Amount</dt><dd className="font-semibold">{formatMoney(order.total_minor)}</dd></div>
        <div><dt className="text-xs uppercase text-ink-muted">Session status</dt><dd className="font-semibold">{s.status}</dd></div>
      </dl>
      <ArafSimulatorPanel
        sessionId={s.id}
        returnUrl={`/checkout/confirmation?order=${order.order_number}&t=${order.tracking_token}&ref=${encodeURIComponent(ref)}`}
        cancelUrl={`/checkout/payment?order=${order.order_number}&t=${order.tracking_token}`}
      />
    </>
  );
}

export default function ArafSimulatorPage({ searchParams }: PageProps<"/checkout/araf-simulator">) {
  return (
    <div className="container-page max-w-3xl py-12">
      <div className="mb-8 flex gap-3 rounded-2xl border-2 border-dashed border-[var(--color-warning)] bg-[#fdf1d8] p-5 text-[var(--color-warning)]">
        <FlaskConical className="size-6 shrink-0" aria-hidden />
        <div>
          <p className="font-bold uppercase tracking-wider">Simulation — not the real ARAF service</p>
          <p className="mt-1 text-sm">This page stands in for ARAF&apos;s hosted financing journey in development and testing. No credit check happens, no money moves, and it is unavailable in production. Each button sends signed test webhooks through the store&apos;s real verification and settlement logic.</p>
        </div>
      </div>
      <h1 className="display-md mb-6">Pay with ARAF — simulator</h1>
      <Suspense fallback={<p>Loading session…</p>}><Body searchParams={searchParams} /></Suspense>
    </div>
  );
}
