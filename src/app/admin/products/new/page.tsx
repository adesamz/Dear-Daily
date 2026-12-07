import { staffDb } from "@/lib/admin/data";
import { PageHeader, Panel } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { createProductAction } from "@/app/admin/_actions/catalogue";

export const metadata = { title: "New product" };

export default async function NewProductPage() {
  const { sb, viewer } = await staffDb("products.write", "/admin/products/new");
  const { data: cats } = await sb.from("categories").select("id, name").order("position");
  const canPrice = viewer.permissions.has("pricing.write");
  return (
    <>
      <PageHeader title="New product" back={{ href: "/admin/products", label: "Products" }}
        description="Start with the essentials. The product is saved as a draft; add more variants, images, nutrition details and SEO on the next screen, then publish." />
      <Panel className="max-w-3xl">
        <AdminForm action={createProductAction} reset={false} className="grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="label" htmlFor="name">Product name</label><input id="name" name="name" required minLength={2} maxLength={160} className="field" /></div>
          <div><label className="label" htmlFor="slug">URL slug</label><input id="slug" name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="generated from the name" className="field" /><p className="mt-1 text-xs text-ink-muted">Lowercase letters, numbers and hyphens.</p></div>
          <div><label className="label" htmlFor="category_id">Category</label><select id="category_id" name="category_id" className="field"><option value="">Choose later</option>{(cats ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div><label className="label" htmlFor="product_type">Type</label><select id="product_type" name="product_type" className="field"><option value="standard">Standard product</option><option value="bundle">Bundle / box</option></select></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="short_description">Short description</label><textarea id="short_description" name="short_description" maxLength={300} rows={2} className="field" /></div>
          <fieldset className="grid gap-4 rounded-xl bg-cream/60 p-4 sm:col-span-2 sm:grid-cols-3">
            <legend className="px-1 text-sm font-semibold text-plum">First variant</legend>
            <div><label className="label" htmlFor="variant_name">Variant name</label><input id="variant_name" name="variant_name" placeholder="e.g. 500ml" className="field" /></div>
            <div><label className="label" htmlFor="sku">SKU</label><input id="sku" name="sku" required pattern="[A-Za-z0-9._\-]{2,40}" className="field" /></div>
            <div><label className="label" htmlFor="price">Price (₦)</label><input id="price" name="price" inputMode="decimal" defaultValue={canPrice ? "" : "0"} readOnly={!canPrice} required className="field" />{!canPrice && <p className="mt-1 text-xs text-ink-muted">A pricing manager sets the price.</p>}</div>
          </fieldset>
          <div className="sm:col-span-2"><Submit>Create draft</Submit></div>
        </AdminForm>
      </Panel>
    </>
  );
}
