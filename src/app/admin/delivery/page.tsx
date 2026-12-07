import Link from "next/link";
import { staffDb, one, listCouriers } from "@/lib/admin/data";
import { formatMoney, minorToMajorString } from "@/lib/money";
import { formatDate, lagosToday } from "@/lib/utils";
import { PageHeader, Panel, Table, Td, Stat } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { StatusBadge } from "@/components/common/status-badge";
import { assignCourierAction } from "@/app/admin/_actions/orders";
import { saveZoneAction, saveSlotAction } from "@/app/admin/_actions/operations";

export const metadata = { title: "Delivery" };
const input = "field !py-2 text-sm";
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type Zone = { id: string; name: string; state: string; cities: string[]; fee_minor: number; free_delivery_threshold_minor: number | null; min_order_minor: number; lead_days: number; same_day_available: boolean; same_day_cutoff: string | null; supports_cold_chain: boolean; daily_capacity: number | null; is_active: boolean; position: number; notes: string | null; delivery_slots: Slot[] };
type Slot = { id: string; label: string; start_time: string; end_time: string; days_of_week: number[]; capacity: number | null; cutoff_minutes: number; is_active: boolean; position: number };
type Del = { id: string; status: string; scheduled_date: string | null; orders: { id: string; order_number: string; full_name: string; fulfilment_status: string; delivery_address: { street?: string; landmark?: string; city?: string } | null } | null; delivery_zones: { name: string } | null; delivery_slots: { label: string } | null; delivery_assignments: { courier_id: string; is_active: boolean }[] };

function ZoneFields({ z }: { z?: Zone }) {
  const k = z?.id ?? "new";
  return (
    <>
      <div><label className="label" htmlFor={`zn-${k}`}>Name</label><input id={`zn-${k}`} name="name" defaultValue={z?.name} required className={input} /></div>
      <div><label className="label" htmlFor={`zs-${k}`}>State</label><input id={`zs-${k}`} name="state" defaultValue={z?.state ?? "Lagos"} className={input} /></div>
      <div className="sm:col-span-2"><label className="label" htmlFor={`zc-${k}`}>Areas / cities (comma separated)</label><input id={`zc-${k}`} name="cities" defaultValue={z?.cities.join(", ")} className={input} /></div>
      <div><label className="label" htmlFor={`zf-${k}`}>Delivery fee (₦)</label><input id={`zf-${k}`} name="fee" defaultValue={z ? minorToMajorString(z.fee_minor) : ""} required className={input} /></div>
      <div><label className="label" htmlFor={`zt-${k}`}>Free above (₦)</label><input id={`zt-${k}`} name="free_threshold" defaultValue={z?.free_delivery_threshold_minor != null ? minorToMajorString(z.free_delivery_threshold_minor) : ""} className={input} /></div>
      <div><label className="label" htmlFor={`zm-${k}`}>Minimum order (₦)</label><input id={`zm-${k}`} name="min_order" defaultValue={z ? minorToMajorString(z.min_order_minor) : ""} className={input} /></div>
      <div><label className="label" htmlFor={`zl-${k}`}>Lead time (days)</label><input id={`zl-${k}`} name="lead_days" type="number" min={0} defaultValue={z?.lead_days ?? 1} className={input} /></div>
      <div><label className="label" htmlFor={`zcap-${k}`}>Daily capacity</label><input id={`zcap-${k}`} name="daily_capacity" type="number" min={0} defaultValue={z?.daily_capacity ?? ""} className={input} /></div>
      <div><label className="label" htmlFor={`zco-${k}`}>Same-day cut-off</label><input id={`zco-${k}`} name="same_day_cutoff" type="time" defaultValue={z?.same_day_cutoff?.slice(0, 5) ?? ""} className={input} /></div>
      <div><label className="label" htmlFor={`zp-${k}`}>Order</label><input id={`zp-${k}`} name="position" type="number" defaultValue={z?.position ?? 0} className={input} /></div>
      <div className="sm:col-span-2"><label className="label" htmlFor={`zno-${k}`}>Notes</label><input id={`zno-${k}`} name="notes" defaultValue={z?.notes ?? ""} className={input} /></div>
      <div className="flex flex-wrap gap-4 text-sm sm:col-span-2">
        <label className="flex items-center gap-2"><input type="checkbox" name="is_active" defaultChecked={z?.is_active ?? true} className="size-4 accent-plum" />Active</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="same_day_available" defaultChecked={z?.same_day_available ?? false} className="size-4 accent-plum" />Same-day delivery</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="supports_cold_chain" defaultChecked={z?.supports_cold_chain ?? true} className="size-4 accent-plum" />Cold-chain capable</label>
      </div>
    </>
  );
}

function SlotForm({ zoneId, s }: { zoneId: string; s?: Slot }) {
  const k = s?.id ?? `new-${zoneId}`;
  return (
    <AdminForm action={saveSlotAction.bind(null, zoneId, s?.id ?? null)} reset={!s} className="grid items-end gap-2 rounded-xl p-3 ring-1 ring-border sm:grid-cols-6">
      <div className="sm:col-span-2"><label className="label" htmlFor={`sl-${k}`}>Label</label><input id={`sl-${k}`} name="label" defaultValue={s?.label} className={input} /></div>
      <div><label className="label" htmlFor={`ss-${k}`}>From</label><input id={`ss-${k}`} name="start_time" type="time" defaultValue={s?.start_time.slice(0, 5) ?? "09:00"} className={input} /></div>
      <div><label className="label" htmlFor={`se-${k}`}>To</label><input id={`se-${k}`} name="end_time" type="time" defaultValue={s?.end_time.slice(0, 5) ?? "12:00"} className={input} /></div>
      <div><label className="label" htmlFor={`sc-${k}`}>Capacity</label><input id={`sc-${k}`} name="capacity" type="number" min={0} defaultValue={s?.capacity ?? ""} className={input} /></div>
      <div><label className="label" htmlFor={`sco-${k}`}>Cut-off (min)</label><input id={`sco-${k}`} name="cutoff_minutes" type="number" min={0} defaultValue={s?.cutoff_minutes ?? 120} className={input} /></div>
      <fieldset className="flex flex-wrap gap-2 text-xs sm:col-span-4"><legend className="sr-only">Days</legend>{DAYS.map((d, i) => <label key={d} className="flex items-center gap-1"><input type="checkbox" name="days" value={i} defaultChecked={s ? s.days_of_week.includes(i) : i !== 0} className="size-3.5 accent-plum" />{d}</label>)}</fieldset>
      <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="is_active" defaultChecked={s?.is_active ?? true} className="size-3.5 accent-plum" />Active</label>
      <input type="hidden" name="position" value={s?.position ?? 0} />
      <Submit variant={s ? "ghost" : "outline"} className="!h-8 text-xs">{s ? "Save slot" : "Add slot"}</Submit>
    </AdminForm>
  );
}

export default async function DeliveryAdminPage({ searchParams }: PageProps<"/admin/delivery">) {
  const sp = await searchParams;
  const { sb } = await staffDb("delivery.manage", "/admin/delivery");
  const date = /^\d{4}-\d{2}-\d{2}$/.test(one(sp.date) ?? "") ? one(sp.date)! : lagosToday();
  const [{ data: zones }, { data: dels }, couriers] = await Promise.all([
    sb.from("delivery_zones").select("*, delivery_slots(*)").order("position"),
    sb.from("deliveries").select("id, status, scheduled_date, orders(id, order_number, full_name, fulfilment_status, delivery_address), delivery_zones(name), delivery_slots(label), delivery_assignments(courier_id, is_active)").eq("scheduled_date", date).order("created_at"),
    listCouriers(),
  ]);
  const deliveries = (dels ?? []) as unknown as Del[];
  const courierName = new Map(couriers.map((c) => [c.id, c.name]));
  const unassigned = deliveries.filter((d) => !d.delivery_assignments.some((a) => a.is_active) && !["delivered", "cancelled", "returned"].includes(d.status)).length;
  const shift = (n: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  return (
    <>
      <PageHeader title="Delivery" description="Plan the day's drops, assign couriers and manage zones, fees and time slots." />
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <Link href={`?date=${shift(-1)}`} className="font-semibold text-plum">← Previous day</Link>
        <form method="get" className="flex gap-2"><input type="date" name="date" defaultValue={date} aria-label="Date" className="field !w-auto !py-1.5 text-sm" /><button className="font-semibold text-plum underline">Go</button></form>
        <Link href={`?date=${shift(1)}`} className="font-semibold text-plum">Next day →</Link>
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label={`Deliveries ${formatDate(date)}`} value={deliveries.length} />
        <Stat label="Unassigned" value={unassigned} tone={unassigned ? "warning" : undefined} />
        <Stat label="Couriers" value={couriers.length} hint={couriers.length ? undefined : "Grant the delivery role in Users & roles"} />
      </div>
      <Table head={["Order", "Address", "Zone / slot", "Order status", "Delivery", "Courier"]} empty="No deliveries scheduled for this date.">
        {deliveries.map((d) => {
          const active = d.delivery_assignments.find((a) => a.is_active);
          const addr = d.orders?.delivery_address;
          return (
            <tr key={d.id}>
              <Td>{d.orders ? <Link href={`/admin/orders/${d.orders.id}`} className="font-semibold text-plum hover:underline">{d.orders.order_number}</Link> : "—"}<span className="block text-xs text-ink-muted">{d.orders?.full_name}</span></Td>
              <Td className="text-xs">{[addr?.street, addr?.city, addr?.landmark].filter(Boolean).join(", ") || "—"}</Td>
              <Td className="text-xs">{d.delivery_zones?.name ?? "—"}<span className="block text-ink-muted">{d.delivery_slots?.label}</span></Td>
              <Td><StatusBadge status={d.orders?.fulfilment_status} /></Td>
              <Td><StatusBadge status={d.status} /></Td>
              <Td>
                {["delivered", "cancelled", "returned"].includes(d.status) ? (active ? courierName.get(active.courier_id) ?? "—" : "—") : (
                  <AdminForm action={assignCourierAction.bind(null, d.id)} reset={false} className="flex gap-1">
                    <select name="courier_id" defaultValue={active?.courier_id ?? ""} aria-label="Courier" className="field !w-36 !py-1 text-xs"><option value="">Choose…</option>{couriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                    <Submit variant="outline" className="!h-8 !px-3 text-xs">{active ? "Reassign" : "Assign"}</Submit>
                  </AdminForm>
                )}
              </Td>
            </tr>
          );
        })}
      </Table>

      <h2 className="mb-4 mt-10 font-display text-2xl text-plum">Zones & slots</h2>
      <div className="space-y-4">
        {((zones ?? []) as Zone[]).map((z) => (
          <details key={z.id} className="rounded-2xl bg-white ring-1 ring-border">
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 p-5"><span className="font-display text-lg text-plum">{z.name}</span><span className="text-xs text-ink-muted">{formatMoney(z.fee_minor)} · {z.delivery_slots.length} slots · {z.is_active ? "active" : "inactive"}</span></summary>
            <div className="space-y-4 border-t border-border p-5">
              <AdminForm action={saveZoneAction.bind(null, z.id)} reset={false} className="grid gap-3 sm:grid-cols-4"><ZoneFields z={z} /><Submit className="sm:w-fit">Save zone</Submit></AdminForm>
              <h3 className="text-sm font-semibold text-plum">Time slots</h3>
              {[...z.delivery_slots].sort((a, b) => a.start_time.localeCompare(b.start_time)).map((s) => <SlotForm key={s.id} zoneId={z.id} s={s} />)}
              <SlotForm zoneId={z.id} />
            </div>
          </details>
        ))}
        <Panel title="New zone"><AdminForm action={saveZoneAction.bind(null, null)} className="grid gap-3 sm:grid-cols-4"><ZoneFields /><Submit className="sm:w-fit">Create zone</Submit></AdminForm></Panel>
      </div>
      <p className="mt-4 text-xs text-ink-muted">Fees and slots apply to new checkouts immediately; existing orders keep the fee they were charged.</p>
    </>
  );
}
