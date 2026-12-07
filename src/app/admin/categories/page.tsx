import { staffDb } from "@/lib/admin/data";
import { PageHeader, Panel } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { ActionButton } from "@/components/common/action-button";
import { saveCategoryAction, deleteCategoryAction } from "@/app/admin/_actions/catalogue";

export const metadata = { title: "Categories" };
const input = "field !py-2 text-sm";

type Cat = { id: string; name: string; slug: string; description: string | null; accent_color: string | null; position: number; is_active: boolean; parent_id: string | null; seo: { title?: string; description?: string } | null };

function CategoryFields({ c, all }: { c?: Cat; all: Cat[] }) {
  const k = c?.id ?? "new";
  return (
    <>
      <div><label className="label" htmlFor={`n-${k}`}>Name</label><input id={`n-${k}`} name="name" defaultValue={c?.name} required className={input} /></div>
      <div><label className="label" htmlFor={`s-${k}`}>Slug</label><input id={`s-${k}`} name="slug" defaultValue={c?.slug} placeholder="from name" className={input} /></div>
      <div><label className="label" htmlFor={`p-${k}`}>Parent</label><select id={`p-${k}`} name="parent_id" defaultValue={c?.parent_id ?? ""} className={input}><option value="">Top level</option>{all.filter((x) => x.id !== c?.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
      <div className="flex gap-3"><div className="flex-1"><label className="label" htmlFor={`a-${k}`}>Accent</label><input id={`a-${k}`} name="accent_color" defaultValue={c?.accent_color ?? ""} placeholder="#DCE8BE" className={input} /></div><div className="w-20"><label className="label" htmlFor={`o-${k}`}>Order</label><input id={`o-${k}`} name="position" type="number" defaultValue={c?.position ?? 0} className={input} /></div></div>
      <div className="sm:col-span-2"><label className="label" htmlFor={`d-${k}`}>Description</label><textarea id={`d-${k}`} name="description" defaultValue={c?.description ?? ""} rows={2} className={input} /></div>
      <div><label className="label" htmlFor={`st-${k}`}>SEO title</label><input id={`st-${k}`} name="seo_title" defaultValue={c?.seo?.title ?? ""} maxLength={70} className={input} /></div>
      <div><label className="label" htmlFor={`sd-${k}`}>SEO description</label><input id={`sd-${k}`} name="seo_description" defaultValue={c?.seo?.description ?? ""} maxLength={170} className={input} /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_active" defaultChecked={c?.is_active ?? true} className="size-4 accent-plum" />Visible on the storefront</label>
    </>
  );
}

export default async function CategoriesPage() {
  const { sb } = await staffDb("categories.write", "/admin/categories");
  const [{ data }, { data: counts }] = await Promise.all([
    sb.from("categories").select("id, name, slug, description, accent_color, position, is_active, parent_id, seo").order("position"),
    sb.from("products").select("category_id"),
  ]);
  const cats = (data ?? []) as Cat[];
  const n = new Map<string, number>();
  for (const r of counts ?? []) if (r.category_id) n.set(r.category_id, (n.get(r.category_id) ?? 0) + 1);
  return (
    <>
      <PageHeader title="Categories" description="Categories organise the shop. Add new product lines (cheese, kefir, smoothies…) without changing code." />
      <div className="grid gap-6 xl:grid-cols-[1fr_26rem]">
        <div className="space-y-4">
          {cats.map((c) => (
            <Panel key={c.id} title={c.name} actions={<span className="text-xs text-ink-muted">{n.get(c.id) ?? 0} products{!c.is_active && " · hidden"}</span>}>
              <AdminForm action={saveCategoryAction.bind(null, c.id)} reset={false} className="grid gap-3 sm:grid-cols-2">
                <CategoryFields c={c} all={cats} />
                <div className="flex items-center gap-2 sm:col-span-2"><Submit>Save</Submit>{!n.get(c.id) && <ActionButton size="sm" variant="ghost" confirm={`Delete “${c.name}”?`} action={deleteCategoryAction.bind(null, c.id)}>Delete</ActionButton>}</div>
              </AdminForm>
            </Panel>
          ))}
        </div>
        <Panel title="New category" className="self-start">
          <AdminForm action={saveCategoryAction.bind(null, null)} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1"><CategoryFields all={cats} /><Submit>Create category</Submit></AdminForm>
        </Panel>
      </div>
    </>
  );
}
