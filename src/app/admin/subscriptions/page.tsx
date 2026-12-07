import Link from "next/link";
import { staffDb, one } from "@/lib/admin/data";
import { formatDate, humanize, lagosToday, addDays } from "@/lib/utils";
import { PageHeader, Table, Td, Stat } from "@/components/admin/ui";
import { ActionButton } from "@/components/common/action-button";
import { StatusBadge } from "@/components/common/status-badge";
import { staffSubscriptionAction } from "@/app/admin/_actions/operations";

export const metadata = { title: "Subscriptions" };

type Sub = { id: string; status: string; frequency: string; next_delivery_date: string | null; billing_mode: string; created_at: string; customers: { full_name: string | null; email: string } | null; delivery_zones: { name: string } | null; subscription_items: { quantity: number; product_variants: { name: string; products: { name: string } } | null }[] };

export default async function SubscriptionsAdminPage({ searchParams }: PageProps<"/admin/subscriptions">) {
  const sp = await searchParams;
  const { sb } = await staffDb("subscriptions.manage", "/admin/subscriptions");
  const status = one(sp.status) ?? "active";
  let q = sb.from("subscriptions").select("id, status, frequency, next_delivery_date, billing_mode, created_at, customers(full_name, email), delivery_zones(name), subscription_items(quantity, product_variants(name, products!product_variants_product_id_fkey(name)))");
  if (status !== "all") q = q.eq("status", status);
  const [{ data }, { data: settings }] = await Promise.all([q.order("next_delivery_date", { ascending: true, nullsFirst: false }).limit(200), sb.from("site_settings").select("value").eq("key", "commerce").single()]);
  const subs = (data ?? []) as unknown as Sub[];
  const enabled = Boolean((settings?.value as { subscriptions_enabled?: boolean } | null)?.subscriptions_enabled);
  const week = addDays(lagosToday(), 7);
  return (
    <>
      <PageHeader title="Subscriptions" description="Recurring orders run in reminder mode: customers get a pay-now link before each delivery. No card is charged automatically." />
      {!enabled && <p className="mb-6 rounded-xl bg-[#fdf1d8] p-4 text-sm text-[var(--color-warning)]">Subscriptions are switched off for customers. Turn them on in Settings → Store & checkout.</p>}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Shown" value={subs.length} />
        <Stat label="Due in 7 days" value={subs.filter((s) => s.status === "active" && s.next_delivery_date && s.next_delivery_date <= week).length} />
        <Stat label="Paused" value={subs.filter((s) => s.status === "paused").length} />
      </div>
      <div className="mb-4 flex gap-2 text-sm">{["active", "paused", "cancelled", "all"].map((s) => <Link key={s} href={`?status=${s}`} className={`rounded-full px-3 py-1.5 ${s === status ? "bg-plum text-white" : "bg-white ring-1 ring-border"}`}>{humanize(s)}</Link>)}</div>
      <Table head={["Customer", "Items", "Frequency", "Next delivery", "Status", ""]} empty="No subscriptions.">
        {subs.map((s) => (
          <tr key={s.id}>
            <Td>{s.customers?.full_name ?? "—"}<span className="block text-xs text-ink-muted">{s.customers?.email}</span></Td>
            <Td className="text-xs">{s.subscription_items.map((i, k) => <span key={k} className="block">{i.quantity} × {i.product_variants?.products.name} {i.product_variants?.name}</span>)}</Td>
            <Td>{humanize(s.frequency)}<span className="block text-xs text-ink-muted">{s.delivery_zones?.name} · {humanize(s.billing_mode)}</span></Td>
            <Td>{formatDate(s.next_delivery_date)}</Td>
            <Td><StatusBadge status={s.status} /></Td>
            <Td>
              {s.status !== "cancelled" && (
                <div className="flex flex-wrap gap-1">
                  {s.status === "active" && <ActionButton size="sm" variant="ghost" action={staffSubscriptionAction.bind(null, s.id, "skip")}>Skip next</ActionButton>}
                  {s.status === "active" ? <ActionButton size="sm" variant="ghost" action={staffSubscriptionAction.bind(null, s.id, "pause")}>Pause</ActionButton> : <ActionButton size="sm" variant="ghost" action={staffSubscriptionAction.bind(null, s.id, "resume")}>Resume</ActionButton>}
                  <ActionButton size="sm" variant="ghost" confirm="Cancel this subscription?" action={staffSubscriptionAction.bind(null, s.id, "cancel")}>Cancel</ActionButton>
                </div>
              )}
            </Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
