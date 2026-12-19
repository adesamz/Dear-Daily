import Link from "next/link";
import { staffDb, one } from "@/lib/admin/data";
import { formatMoney } from "@/lib/money";
import { formatDateTime, humanize } from "@/lib/utils";
import { arafAvailable, LIVE_ARAF_IMPLEMENTED } from "@/lib/payments/araf";
import { env } from "@/lib/env";
import { PageHeader, Panel, Table, Td, Stat } from "@/components/admin/ui";
import { StatusBadge } from "@/components/common/status-badge";
import { ArafStageBadge } from "@/components/common/araf-stage-badge";
import { ArafSettingsForm } from "@/app/admin/settings/sections";
import { listArafSettlements, type ArafSettlement } from "@/lib/payments/araf/settlements";

export const metadata = { title: "Pay with ARAF" };

type Session = { id: string; status: string; environment: string; external_session_id: string | null; settlement_reference: string | null; settlement_amount_minor: number | null; settled_at: string | null; decision_at: string | null; created_at: string; orders: { id: string; order_number: string; total_minor: number; payment_status: string } | null };

export default async function ArafAdminPage({ searchParams }: PageProps<"/admin/payments/araf">) {
  const sp = await searchParams;
  const { sb, viewer } = await staffDb("araf.read", "/admin/payments/araf");
  const status = one(sp.status);
  let q = sb.from("araf_checkout_sessions").select("id, status, environment, external_session_id, settlement_reference, settlement_amount_minor, settled_at, decision_at, created_at, orders(id, order_number, total_minor, payment_status)");
  if (status) q = q.eq("status", status);
  const [{ data }, { data: setting }, { data: provider }, { data: events }] = await Promise.all([
    q.order("created_at", { ascending: false }).limit(100),
    sb.from("site_settings").select("value").eq("key", "araf").single(),
    sb.from("payment_providers").select("is_enabled").eq("id", "araf").single(),
    sb.from("araf_session_events").select("id, from_status, to_status, source, note, created_at").order("created_at", { ascending: false }).limit(15),
  ]);
  const sessions = (data ?? []) as unknown as Session[];
  const mode = env().ARAF_MODE;
  const settlements = mode === "sandbox" ? await listArafSettlements() : null;
  const available = arafAvailable();
  const by = (s: string[]) => sessions.filter((x) => s.includes(x.status)).length;
  return (
    <>
      <PageHeader title="Pay with ARAF" back={{ href: "/admin/payments", label: "Payments" }} description="Alternative financing checkout. Approval by ARAF is not payment — orders are released only after a verified settlement event for the exact amount." />
      <div className={`mb-6 rounded-2xl p-5 text-sm ring-1 ${available ? "bg-[#fdf1d8] ring-[#ecd29a]" : "bg-white ring-border"}`}>
        <p className="font-semibold text-plum">Integration status: {mode === "sandbox" ? (available ? "Sandbox (test mode)" : "Sandbox configured but unavailable in this environment") : mode === "simulator" ? "Simulator mode is no longer supported (use sandbox)" : mode === "live" ? (LIVE_ARAF_IMPLEMENTED ? "Live" : "Live mode requested — not implemented") : "Disabled"}</p>
        <p className="mt-1 text-ink-muted">
          {LIVE_ARAF_IMPLEMENTED ? "" : "The live ARAF connection has not been built: it needs ARAF's official API documentation, sandbox credentials and a signed agreement. "}
          Simulator sessions are tagged “sandbox” and never count towards live revenue. Checkout shows ARAF only when the provider is enabled, the mode is available and the order is eligible.
          {" "}Provider toggle: <strong>{provider?.is_enabled ? "enabled" : "disabled"}</strong>{viewer.permissions.has("payments.configure") && <> (<Link href="/admin/integrations" className="underline">change</Link>)</>}.
        </p>
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Sessions (last 100)" value={sessions.length} />
        <Stat label="Submitted" value={by(["application_pending", "application_in_progress", "submitted", "under_review", "offer_available"])} />
        <Stat label="Approved" value={by(["offer_accepted", "settlement_pending", "settled"])} hint={by(["settlement_pending"]) ? `${by(["settlement_pending"])} not paid yet — goods held` : "Goods ship only once settled"} tone={by(["settlement_pending"]) ? "warning" : undefined} />
        <Stat label="Failed" value={by(["declined", "failed", "expired", "cancelled", "reversed"])} />
      </div>
      <Table head={["Order", "Session", "Status", "Order total", "Paid to vendor", "Created"]} empty="No ARAF sessions yet.">
        {sessions.map((s) => (
          <tr key={s.id}>
            <Td>{s.orders ? <Link href={`/admin/orders/${s.orders.id}`} className="font-semibold text-plum hover:underline">{s.orders.order_number}</Link> : "—"}{s.orders && <span className="block"><StatusBadge status={s.orders.payment_status} /></span>}</Td>
            <Td><span className="font-mono text-xs">{s.external_session_id ?? s.id.slice(0, 8)}</span><span className="block text-xs text-ink-muted">{s.environment}</span></Td>
            <Td><ArafStageBadge status={s.status} /><span className="block text-xs text-ink-muted">{humanize(s.status)}</span>{s.decision_at && <span className="block text-xs text-ink-muted">decided {formatDateTime(s.decision_at)}</span>}</Td>
            <Td className="tabular-nums">{s.orders ? formatMoney(s.orders.total_minor) : "—"}</Td>
            <Td className="text-xs">{s.settlement_amount_minor != null ? <>{formatMoney(s.settlement_amount_minor)}<span className="block text-ink-muted">{s.settlement_reference} · {formatDateTime(s.settled_at)}</span></> : "—"}</Td>
            <Td className="text-ink-muted">{formatDateTime(s.created_at)}</Td>
          </tr>
        ))}
      </Table>
      {settlements && (
        <div className="mt-8">
          <Panel title="ARAF settlements (sandbox)">
            {settlements.ok ? (
              <Table head={["Vendor payment", "Order", "Vendor", "Amount", "Status", "Reconciliation", "Confirmed"]} empty="No vendor payments from ARAF yet. Sandbox settlements appear once a vendor is approved and an order is financed.">
                {(settlements.data as ArafSettlement[]).map((s) => (
                  <tr key={s.payment_reference}>
                    <Td className="font-mono text-xs">{s.payment_reference}</Td>
                    <Td>{s.merchant_order_reference}</Td>
                    <Td>{s.vendor_name ?? s.vendor_reference}</Td>
                    <Td className="tabular-nums">{formatMoney(s.amount)}</Td>
                    <Td><StatusBadge status={s.status} /></Td>
                    <Td><StatusBadge status={s.reconciliation_status} /></Td>
                    <Td className="text-ink-muted">{s.confirmed_at ? formatDateTime(s.confirmed_at) : "–"}</Td>
                  </tr>
                ))}
              </Table>
            ) : (
              <p className="text-sm text-ink-muted">Could not load ARAF settlements: {settlements.error}</p>
            )}
          </Panel>
        </div>
      )}
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Panel title="Recent ARAF events">
          <ul className="divide-y divide-border text-sm">
            {((events ?? []) as { id: string; from_status: string | null; to_status: string; source: string; note: string | null; created_at: string }[]).map((e) => (
              <li key={e.id} className="flex justify-between gap-2 py-2"><span>{e.from_status ? `${humanize(e.from_status)} → ` : ""}<strong>{humanize(e.to_status)}</strong> <span className="text-xs text-ink-muted">via {e.source}{e.note ? ` — ${e.note}` : ""}</span></span><span className="shrink-0 text-xs text-ink-muted">{formatDateTime(e.created_at)}</span></li>
            ))}
            {(events ?? []).length === 0 && <li className="py-2 text-ink-muted">No events.</li>}
          </ul>
        </Panel>
        {viewer.permissions.has("araf.configure") && <Panel title="Eligibility & disclosure"><ArafSettingsForm value={(setting?.value ?? {}) as Record<string, unknown>} /></Panel>}
      </div>
    </>
  );
}
