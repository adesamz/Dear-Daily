import { staffDb } from "@/lib/admin/data";
import { PageHeader, Panel } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { ActionButton } from "@/components/common/action-button";
import { saveCollectionAction, deleteCollectionAction, addToCollectionAction, removeFromCollectionAction } from "@/app/admin/_actions/catalogue";

export const metadata = { title: "Collections" };
const input = "field !py-2 text-sm";

type Col = { id: string; name: string; slug: string; description: string | null; accent_color: string | null; position: number; is_active: boolean; seo: { title?: string; description?: string } | null; collection_products: { position: number; products: { id: string; name: string; status: string } }[] };

function Fields({ c }: { c?: Col }) {
  const k = c?.id ?? "new";
  return (
    <>
      <div><label className="label" htmlFor={`n-${k}`}>Name</label><input id={`n-${k}`} name="name" defaultValue={c?.name} required className={input} /></div>
      <div><label className="label" htmlFor={`s-${k}`}>Slug</label><input id={`s-${k}`} name="slug" defaultValue={c?.slug} placeholder="from name" className={input} /></div>
      <div className="sm:col-span-2"><label className="label" htmlFor={`d-${k}`}>Description</label><textarea id={`d-${k}`} name="description" defaultValue={c?.description ?? ""} rows={2} className={input} /></div>
      <div><label className="label" htmlFor={`a-${k}`}>Accent colour</label><input id={`a-${k}`} name="accent_color" defaultValue={c?.accent_color ?? ""} placeholder="#FBE5E7" className={input} /></div>
      <div><label className="label" htmlFor={`o-${k}`}>Order</label><input id={`o-${k}`} name="position" type="number" defaultValue={c?.position ?? 0} className={input} /></div>
      <div><label className="label" htmlFor={`st-${k}`}>SEO title</label><input id={`st-${k}`} name="seo_title" defaultValue={c?.seo?.title ?? ""} className={input} /></div>
      <div><label className="label" htmlFor={`sd-${k}`}>SEO description</label><input id={`sd-${k}`} name="seo_description" defaultValue={c?.seo?.description ?? ""} className={input} /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_active" defaultChecked={c?.is_active ?? true} className="size-4 accent-plum" />Visible</label>
    </>
  );
}

export default async function CollectionsPage() {
  const { sb } = await staffDb("categories.write", "/admin/collections");
  const [{ data }, { data: products }] = await Promise.all([
    sb.from("collections").select("id, name, slug, description, accent_color, position, is_active, seo, collection_products(position, products(id, name, status))").order("position"),
    sb.from("products").select("id, name").neq("status", "archived").order("name"),
  ]);
  const cols = (data ?? []) as unknown as Col[];
  return (
    <>
      <PageHeader title="Collections" description="Curated groupings such as “Breakfast favourites” or “Gift boxes”, shown at /collections/[slug]." />
      <div className="grid gap-6 xl:grid-cols-[1fr_26rem]">
        <div className="space-y-4">
          {cols.length === 0 && <p className="text-sm text-ink-muted">No collections yet.</p>}
          {cols.map((c) => {
            const items = [...c.collection_products].sort((a, b) => a.position - b.position);
            const inIt = new Set(items.map((i) => i.products.id));
            return (
              <Panel key={c.id} title={c.name} actions={<span className="text-xs text-ink-muted">/collections/{c.slug}</span>}>
                <AdminForm action={saveCollectionAction.bind(null, c.id)} reset={false} className="grid gap-3 sm:grid-cols-2">
                  <Fields c={c} />
                  <div className="flex gap-2 sm:col-span-2"><Submit>Save</Submit><ActionButton size="sm" variant="ghost" confirm={`Delete “${c.name}”?`} action={deleteCollectionAction.bind(null, c.id)}>Delete</ActionButton></div>
                </AdminForm>
                <h3 className="mt-5 text-sm font-semibold text-plum">Products ({items.length})</h3>
                <ul className="mt-2 divide-y divide-border text-sm">
                  {items.map((i) => (
                    <li key={i.products.id} className="flex items-center justify-between py-2"><span>{i.products.name}{i.products.status !== "active" && <span className="ml-2 text-xs text-ink-muted">({i.products.status} — hidden on store)</span>}</span><ActionButton size="sm" variant="ghost" action={removeFromCollectionAction.bind(null, c.id, i.products.id)}>Remove</ActionButton></li>
                  ))}
                </ul>
                <AdminForm action={addToCollectionAction.bind(null, c.id)} className="mt-3 flex gap-2">
                  <select name="product_id" aria-label="Product to add" className={input}>{(products ?? []).filter((p) => !inIt.has(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                  <Submit variant="outline">Add</Submit>
                </AdminForm>
              </Panel>
            );
          })}
        </div>
        <Panel title="New collection" className="self-start"><AdminForm action={saveCollectionAction.bind(null, null)} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1"><Fields /><Submit>Create</Submit></AdminForm></Panel>
      </div>
    </>
  );
}
