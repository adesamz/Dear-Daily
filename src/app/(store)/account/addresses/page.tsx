import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { getDeliveryOptions } from "@/lib/catalogue";
import { deleteAddressAction, saveAddressAction } from "@/app/actions/account";
import { ActionForm } from "@/components/common/form-state";
import { SubmitButton } from "@/components/common/submit-button";
import { ActionButton } from "@/components/common/action-button";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Addresses", robots: { index: false } };

type Zone = { id: string; name: string };
type Addr = { id: string; label: string; recipient_name: string | null; phone: string | null; street: string; city: string; state: string; landmark: string | null; zone_id: string | null; is_default: boolean };

function AddressFields({ a, zones }: { a?: Addr; zones: Zone[] }) {
  const id = a?.id ?? "new";
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {a && <input type="hidden" name="id" value={a.id} />}
      <div><label className="label" htmlFor={`label-${id}`}>Label</label><input id={`label-${id}`} name="label" defaultValue={a?.label ?? "Home"} required className="field" /></div>
      <div><label className="label" htmlFor={`zone-${id}`}>Delivery area</label><select id={`zone-${id}`} name="zone_id" defaultValue={a?.zone_id ?? ""} className="field"><option value="">—</option>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></div>
      <div className="sm:col-span-2"><label className="label" htmlFor={`street-${id}`}>Street address</label><input id={`street-${id}`} name="street" defaultValue={a?.street} required className="field" autoComplete="street-address" /></div>
      <div><label className="label" htmlFor={`city-${id}`}>City / area</label><input id={`city-${id}`} name="city" defaultValue={a?.city} required className="field" /></div>
      <div><label className="label" htmlFor={`state-${id}`}>State</label><input id={`state-${id}`} name="state" defaultValue={a?.state ?? "Lagos"} required className="field" /></div>
      <div><label className="label" htmlFor={`rn-${id}`}>Recipient (optional)</label><input id={`rn-${id}`} name="recipient_name" defaultValue={a?.recipient_name ?? ""} className="field" /></div>
      <div><label className="label" htmlFor={`ph-${id}`}>Phone (optional)</label><input id={`ph-${id}`} name="phone" type="tel" defaultValue={a?.phone ?? ""} className="field" /></div>
      <div className="sm:col-span-2"><label className="label" htmlFor={`lm-${id}`}>Landmark (optional)</label><input id={`lm-${id}`} name="landmark" defaultValue={a?.landmark ?? ""} className="field" /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_default" defaultChecked={a?.is_default} className="size-4 accent-berry" /> Default address</label>
    </div>
  );
}

export default async function AddressesPage() {
  const viewer = await requireUser("/account/addresses");
  const sb = await createClient();
  const [{ data: customer }, { zones }] = await Promise.all([
    sb.from("customers").select("customer_addresses(*)").eq("user_id", viewer.id).maybeSingle(),
    getDeliveryOptions(),
  ]);
  const addresses = ((customer?.customer_addresses ?? []) as Addr[]).sort((a, b) => Number(b.is_default) - Number(a.is_default));
  return (
    <div className="space-y-8">
      <h1 className="display-md">Addresses</h1>
      {addresses.map((a) => (
        <details key={a.id} className="rounded-[1.5rem] bg-white p-6 ring-1 ring-border">
          <summary className="flex cursor-pointer flex-wrap items-center gap-2">
            <span className="font-semibold text-plum">{a.label}</span>{a.is_default && <Badge tone="sage">Default</Badge>}
            <span className="w-full text-sm text-ink-muted">{a.street}, {a.city}, {a.state}</span>
          </summary>
          <ActionForm action={saveAddressAction} className="mt-6 space-y-4">
            <AddressFields a={a} zones={zones} />
            <div className="flex gap-3"><SubmitButton size="sm">Save</SubmitButton><ActionButton type="button" size="sm" variant="ghost" confirm="Delete this address?" action={deleteAddressAction.bind(null, a.id)}>Delete</ActionButton></div>
          </ActionForm>
        </details>
      ))}
      <section className="rounded-[1.5rem] bg-white p-6 ring-1 ring-border">
        <h2 className="mb-5 font-display text-xl text-plum">Add an address</h2>
        <ActionForm action={saveAddressAction} className="space-y-4" resetOnSuccess>
          <AddressFields zones={zones} />
          <SubmitButton>Add address</SubmitButton>
        </ActionForm>
      </section>
    </div>
  );
}
