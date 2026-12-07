import Link from "next/link";
import { staffDb, one, pageOf, likeSafe } from "@/lib/admin/data";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime, humanize, lagosToday } from "@/lib/utils";
import { PageHeader, Panel, Table, Td, FilterBar } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { receiveBatchAction, adjustBatchAction, setBatchQualityAction } from "@/app/admin/_actions/operations";

export const metadata = { title: "Batches" };
const PAGE = 30;
const input = "field !py-2 text-sm";

type Batch = {
  id: string; batch_number: string; manufactured_on: string | null; received_on: string; expires_on: string | null;
  qty_received: number; qty_available: number; qty_reserved: number; qty_sold: number; qty_damaged: number; qty_expired: number;
  unit_cost_minor: number | null; supplier: string | null; quality_status: string; notes: string | null;
  product_variants: { name: string; sku: string; products: { name: string } } | null;
  inventory_locations: { code: string } | null;
};

export default async function BatchesPage({ searchParams }: PageProps<"/admin/inventory/batches">) {
  const sp = await searchParams;
  const { sb, viewer } = await staffDb("inventory.read", "/admin/inventory/batches");
  const page = pageOf(sp);
  const view = one(sp.view) ?? "open";
  const q = likeSafe(one(sp.q) ?? "");
  const today = lagosToday();
  let query = sb
    .from("inventory_batches")
    .select("id, batch_number, manufactured_on, received_on, expires_on, qty_received, qty_available, qty_reserved, qty_sold, qty_damaged, qty_expired, unit_cost_minor, supplier, quality_status, notes, product_variants(name, sku, products!product_variants_product_id_fkey(name)), inventory_locations(code)", { count: "exact" });
  if (view === "open") query = query.gt("qty_available", 0);
  if (view === "held") query = query.neq("quality_status", "released");
  if (view === "expiring") query = query.gt("qty_available", 0).lte("expires_on", new Date(Date.parse(today) + 3 * 86_400_000).toISOString().slice(0, 10));
  if (q) query = query.ilike("batch_number", `%${q}%`);
  const [{ data, count }, { data: variants }, { data: locs }, { data: moves }] = await Promise.all([
    query.order("expires_on", { ascending: true, nullsFirst: false }).range((page - 1) * PAGE, page * PAGE - 1),
    sb.from("product_variants").select("id, name, sku, track_inventory, products!product_variants_product_id_fkey(name, product_type)").eq("track_inventory", true).order("sku"),
    sb.from("inventory_locations").select("id, name, code").eq("is_active", true).order("name"),
    sb.from("inventory_movements").select("id, movement_type, quantity, reason, reference_type, reference_id, created_at, product_variants(sku)").order("created_at", { ascending: false }).limit(25),
  ]);
  const batches = (data ?? []) as unknown as Batch[];
  const write = viewer.permissions.has("inventory.write");
  const stockable = ((variants ?? []) as unknown as { id: string; name: string; sku: string; products: { name: string; product_type: string } }[]).filter((v) => v.products.product_type !== "bundle");

  return (
    <>
      <PageHeader title="Batches & receiving" back={{ href: "/admin/inventory", label: "Inventory" }} description="Every unit belongs to a batch with an expiry date. Adjustments require a reason and are kept in an immutable ledger." />
      {write && (
        <Panel title="Receive stock" className="mb-6">
          <AdminForm action={receiveBatchAction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="lg:col-span-2"><label className="label" htmlFor="variant_id">Variant</label><select id="variant_id" name="variant_id" required className={input}><option value="">Choose…</option>{stockable.map((v) => <option key={v.id} value={v.id}>{v.products.name} · {v.name} ({v.sku})</option>)}</select></div>
            <div><label className="label" htmlFor="location_id">Location</label><select id="location_id" name="location_id" required className={input}>{(locs ?? []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
            <div><label className="label" htmlFor="batch_number">Batch number</label><input id="batch_number" name="batch_number" required className={input} /></div>
            <div><label className="label" htmlFor="quantity">Quantity</label><input id="quantity" name="quantity" type="number" min={1} required className={input} /></div>
            <div><label className="label" htmlFor="manufactured_on">Production date</label><input id="manufactured_on" name="manufactured_on" type="date" max={today} className={input} /></div>
            <div><label className="label" htmlFor="expires_on">Expiry date</label><input id="expires_on" name="expires_on" type="date" min={today} required className={input} /></div>
            <div><label className="label" htmlFor="unit_cost">Unit cost (₦)</label><input id="unit_cost" name="unit_cost" inputMode="decimal" className={input} /></div>
            <div><label className="label" htmlFor="supplier">Supplier</label><input id="supplier" name="supplier" className={input} /></div>
            <div><label className="label" htmlFor="storage">Storage</label><input id="storage" name="storage" placeholder="e.g. 2–6 °C" className={input} /></div>
            <div><label className="label" htmlFor="quality_status">Quality</label><select id="quality_status" name="quality_status" className={input}><option value="released">Released for sale</option><option value="quarantine">Hold for QC</option></select></div>
            <div><label className="label" htmlFor="notes">Notes</label><input id="notes" name="notes" className={input} /></div>
            <div className="sm:col-span-2 lg:col-span-4"><Submit>Receive batch</Submit></div>
          </AdminForm>
        </Panel>
      )}

      <FilterBar>
        <select name="view" defaultValue={view} aria-label="Show" className="field !w-auto !py-2 text-sm"><option value="open">With stock</option><option value="expiring">Expiring ≤ 3 days</option><option value="held">Held / rejected</option><option value="all">All batches</option></select>
        <input name="q" defaultValue={one(sp.q)} placeholder="Batch number" aria-label="Batch number" className="field !w-48 !py-2 text-sm" />
        <Button type="submit" size="sm">Filter</Button>
      </FilterBar>
      <Table head={["Batch", "Product", "Expiry", "Received", "Available", "Reserved", "Sold / lost", "Quality", ""]} empty="No batches match.">
        {batches.map((b) => {
          const expired = b.expires_on !== null && b.expires_on < today;
          return (
            <tr key={b.id} className={expired ? "bg-[#fde8e6]/40" : undefined}>
              <Td><span className="font-mono text-xs font-semibold">{b.batch_number}</span><span className="block text-xs text-ink-muted">{b.inventory_locations?.code} · {b.supplier ?? "—"}{b.unit_cost_minor != null && ` · ${formatMoney(b.unit_cost_minor)}/unit`}</span></Td>
              <Td>{b.product_variants?.products.name}<span className="block text-xs text-ink-muted">{b.product_variants?.name} · {b.product_variants?.sku}</span></Td>
              <Td className={expired ? "font-semibold text-[var(--color-danger)]" : undefined}>{formatDate(b.expires_on)}{expired && " · expired"}</Td>
              <Td className="text-ink-muted">{formatDate(b.received_on)}</Td>
              <Td className="tabular-nums font-semibold">{b.qty_available}<span className="font-normal text-ink-muted"> / {b.qty_received}</span></Td>
              <Td className="tabular-nums">{b.qty_reserved}</Td>
              <Td className="tabular-nums text-xs">{b.qty_sold} sold · {b.qty_damaged} damaged · {b.qty_expired} expired</Td>
              <Td><StatusBadge status={b.quality_status === "quarantine" ? "quarantined" : b.quality_status === "released" ? "available" : b.quality_status} /></Td>
              <Td>
                {write && (
                  <details className="relative">
                    <summary className="cursor-pointer text-xs font-semibold text-plum">Manage</summary>
                    <div className="absolute right-0 z-10 mt-2 w-80 space-y-4 rounded-xl bg-white p-4 shadow-lg ring-1 ring-border">
                      <AdminForm action={adjustBatchAction.bind(null, b.id)} className="space-y-2">
                        <p className="text-xs font-semibold text-plum">Adjust stock</p>
                        <div className="flex gap-2">
                          <select name="kind" aria-label="Adjustment type" className="field !py-1 text-xs"><option value="damage">Damaged (remove)</option><option value="expire">Expired (remove)</option><option value="adjust">Count correction (±)</option></select>
                          <input name="quantity" type="number" aria-label="Quantity" className="field !w-20 !py-1 text-xs" required />
                        </div>
                        <input name="reason" required minLength={3} placeholder="Reason" aria-label="Reason" className="field !py-1 text-xs" />
                        <Submit className="!h-8 text-xs">Record</Submit>
                      </AdminForm>
                      <AdminForm action={setBatchQualityAction.bind(null, b.id)} className="space-y-2 border-t border-border pt-3">
                        <p className="text-xs font-semibold text-plum">Quality status</p>
                        <select name="status" defaultValue={b.quality_status} aria-label="Quality status" className="field !py-1 text-xs"><option value="released">Released</option><option value="quarantine">Hold (quarantine)</option><option value="rejected">Rejected</option></select>
                        <input name="reason" required minLength={3} placeholder="Reason" aria-label="Reason" className="field !py-1 text-xs" />
                        <Submit variant="outline" className="!h-8 text-xs">Update</Submit>
                      </AdminForm>
                    </div>
                  </details>
                )}
              </Td>
            </tr>
          );
        })}
      </Table>
      <div className="mt-4 flex justify-between text-sm">
        {page > 1 ? <Link href={`?view=${view}&page=${page - 1}`} className="font-semibold text-plum">← Previous</Link> : <span />}
        {(count ?? 0) > page * PAGE && <Link href={`?view=${view}&page=${page + 1}`} className="font-semibold text-plum">Next →</Link>}
      </div>

      <Panel title="Recent stock movements" className="mt-8">
        <ul className="divide-y divide-border text-sm">
          {((moves ?? []) as unknown as { id: number; movement_type: string; quantity: number; reason: string | null; reference_type: string | null; reference_id: string | null; created_at: string; product_variants: { sku: string } | null }[]).map((m) => (
            <li key={m.id} className="flex flex-wrap justify-between gap-2 py-2"><span><span className="font-medium">{humanize(m.movement_type)}</span> · {m.product_variants?.sku} · <span className="tabular-nums">{m.quantity}</span>{m.reason && <span className="text-ink-muted"> — {m.reason}</span>}</span><span className="text-xs text-ink-muted">{formatDateTime(m.created_at)}</span></li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
