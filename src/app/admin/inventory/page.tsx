import Link from "next/link";
import { staffDb } from "@/lib/admin/data";
import { formatMoney } from "@/lib/money";
import { formatDate, lagosToday } from "@/lib/utils";
import { PageHeader, Panel, Stat, Table, Td } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { Button } from "@/components/ui/button";
import { saveLocationAction } from "@/app/admin/_actions/operations";

export const metadata = { title: "Inventory" };

type Row = { product: string; variant: string; sku: string; available: number; reserved: number; sold: number; damaged: number; expired: number; sellable: number; valuation_minor: number; next_expiry: string | null };
type Loc = { id: string; name: string; code: string; address: string | null; city: string | null; state: string | null; is_active: boolean; is_pickup_point: boolean; has_cold_storage: boolean; pickup_instructions: string | null };

function daysUntil(d: string | null, today: string) {
  if (!d) return null;
  return Math.round((Date.parse(d) - Date.parse(today)) / 86_400_000);
}

export default async function InventoryPage() {
  const { sb, viewer } = await staffDb("inventory.read", "/admin/inventory");
  const [{ data, error }, { data: locs }, { data: settings }] = await Promise.all([
    sb.rpc("report_inventory"),
    sb.from("inventory_locations").select("*").order("name"),
    sb.from("site_settings").select("value").eq("key", "notifications").maybeSingle(),
  ]);
  const rows = (data ?? []) as Row[];
  const s = (settings?.value ?? {}) as { low_stock_threshold?: number; near_expiry_days?: number };
  const low = s.low_stock_threshold ?? 10;
  const near = s.near_expiry_days ?? 3;
  const today = lagosToday();
  const totalValue = rows.reduce((n, r) => n + Number(r.valuation_minor ?? 0), 0);
  const lowRows = rows.filter((r) => r.sellable <= low);
  const nearRows = rows.filter((r) => { const d = daysUntil(r.next_expiry, today); return d !== null && d <= near; });
  const write = viewer.permissions.has("inventory.write");
  const input = "field !py-2 text-sm";

  return (
    <>
      <PageHeader title="Inventory" description="Stock is held in dated batches and always sold first-expiry-first-out. Expired or held batches are never sellable."
        actions={<Button asChild size="sm"><Link href="/admin/inventory/batches">Batches & receiving</Link></Button>} />
      {error && <p className="mb-4 rounded-lg bg-[#fde8e6] p-3 text-sm text-[var(--color-danger)]">Could not load the stock report.</p>}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="SKUs" value={rows.length} />
        <Stat label="Stock value (at cost)" value={formatMoney(totalValue)} hint="Batches with a recorded unit cost" />
        <Stat label={`Low stock (≤ ${low})`} value={lowRows.length} tone={lowRows.length ? "warning" : undefined} />
        <Stat label={`Expiring within ${near} days`} value={nearRows.length} tone={nearRows.length ? "danger" : undefined} />
      </div>
      <Table head={["Product", "SKU", "Sellable", "On hand", "Reserved", "Sold", "Damaged", "Expired", "Next expiry", "Value"]} empty="No variants yet.">
        {rows.map((r) => {
          const d = daysUntil(r.next_expiry, today);
          return (
            <tr key={r.sku} className={r.sellable <= low ? "bg-[#fdf1d8]/40" : undefined}>
              <Td><span className="font-medium">{r.product}</span><span className="block text-xs text-ink-muted">{r.variant}</span></Td>
              <Td className="font-mono text-xs">{r.sku}</Td>
              <Td className="tabular-nums font-semibold">{r.sellable}</Td>
              <Td className="tabular-nums">{r.available}</Td>
              <Td className="tabular-nums">{r.reserved}</Td>
              <Td className="tabular-nums">{r.sold}</Td>
              <Td className="tabular-nums">{r.damaged}</Td>
              <Td className="tabular-nums">{r.expired}</Td>
              <Td className={d !== null && d <= near ? "font-semibold text-[var(--color-danger)]" : "text-ink-muted"}>{r.next_expiry ? `${formatDate(r.next_expiry)}${d !== null ? ` (${d}d)` : ""}` : "—"}</Td>
              <Td className="tabular-nums">{formatMoney(r.valuation_minor ?? 0)}</Td>
            </tr>
          );
        })}
      </Table>

      <h2 className="mb-4 mt-10 font-display text-2xl text-plum">Locations</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        {[...((locs ?? []) as Loc[]), null].map((l) => (
          <Panel key={l?.id ?? "new"} title={l ? `${l.name} (${l.code})` : "Add a location"}>
            <AdminForm action={saveLocationAction.bind(null, l?.id ?? null)} reset={!l} className="grid gap-3 sm:grid-cols-2">
              <fieldset disabled={!write} className="contents">
                <div><label className="label" htmlFor={`ln-${l?.id}`}>Name</label><input id={`ln-${l?.id}`} name="name" defaultValue={l?.name} required className={input} /></div>
                <div><label className="label" htmlFor={`lc-${l?.id}`}>Code</label><input id={`lc-${l?.id}`} name="code" defaultValue={l?.code} required className={input} /></div>
                <div className="sm:col-span-2"><label className="label" htmlFor={`la-${l?.id}`}>Address</label><input id={`la-${l?.id}`} name="address" defaultValue={l?.address ?? ""} className={input} /></div>
                <div><label className="label" htmlFor={`lci-${l?.id}`}>City</label><input id={`lci-${l?.id}`} name="city" defaultValue={l?.city ?? ""} className={input} /></div>
                <div><label className="label" htmlFor={`ls-${l?.id}`}>State</label><input id={`ls-${l?.id}`} name="state" defaultValue={l?.state ?? "Lagos"} className={input} /></div>
                <div className="sm:col-span-2"><label className="label" htmlFor={`lp-${l?.id}`}>Pickup instructions</label><input id={`lp-${l?.id}`} name="pickup_instructions" defaultValue={l?.pickup_instructions ?? ""} className={input} /></div>
                <div className="flex flex-wrap gap-4 text-sm sm:col-span-2">
                  <label className="flex items-center gap-2"><input type="checkbox" name="is_active" defaultChecked={l?.is_active ?? true} className="size-4 accent-plum" />Active</label>
                  <label className="flex items-center gap-2"><input type="checkbox" name="is_pickup_point" defaultChecked={l?.is_pickup_point ?? false} className="size-4 accent-plum" />Customer pickup point</label>
                  <label className="flex items-center gap-2"><input type="checkbox" name="has_cold_storage" defaultChecked={l?.has_cold_storage ?? true} className="size-4 accent-plum" />Cold storage</label>
                </div>
                {write && <Submit>{l ? "Save" : "Add location"}</Submit>}
              </fieldset>
            </AdminForm>
          </Panel>
        ))}
      </div>
    </>
  );
}
