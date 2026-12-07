import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { staffDb } from "@/lib/admin/data";
import { formatMoney, minorToMajorString } from "@/lib/money";
import { formatDateTime } from "@/lib/utils";
import { PageHeader, Panel, Table, Td } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { ActionButton } from "@/components/common/action-button";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import {
  updateProductAction, setProductStatusAction, deleteDraftProductAction, saveVariantAction, deleteVariantAction,
  schedulePriceAction, cancelScheduledPriceAction, uploadProductImageAction, attachMediaAction, updateImageAction,
  featureImageAction, removeImageAction, saveBundleAction, moderateReviewAction,
} from "@/app/admin/_actions/catalogue";

export const metadata = { title: "Edit product" };

type Variant = { id: string; name: string; sku: string; price_minor: number; compare_at_price_minor: number | null; cost_minor: number | null; volume_ml: number | null; weight_grams: number | null; position: number; is_active: boolean; track_inventory: boolean };
type Img = { id: string; url: string; alt: string; position: number; is_featured: boolean; is_placeholder: boolean };

const input = "field !py-2 text-sm";

export default async function EditProductPage({ params }: PageProps<"/admin/products/[id]">) {
  const { id } = await params;
  const { sb, viewer } = await staffDb("products.read", `/admin/products/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const can = (p: Parameters<typeof viewer.permissions.has>[0]) => viewer.permissions.has(p);
  const { data: p } = await sb
    .from("products")
    .select("*, product_variants!product_variants_product_id_fkey(*), product_images(*), bundle_components!bundle_components_bundle_product_id_fkey(variant_id, quantity)")
    .eq("id", id)
    .maybeSingle();
  if (!p) notFound();
  const variants = ([...(p.product_variants ?? [])] as Variant[]).sort((a, b) => a.position - b.position);
  const images = ([...(p.product_images ?? [])] as Img[]).sort((a, b) => a.position - b.position);
  const variantIds = variants.map((v) => v.id);
  const [{ data: cats }, { data: avail }, { data: history }, { data: reviews }, { data: library }, { data: allVariants }] = await Promise.all([
    sb.from("categories").select("id, name").order("position"),
    variantIds.length ? sb.rpc("variant_availability", { p_variant_ids: variantIds }) : Promise.resolve({ data: [] }),
    variantIds.length ? sb.from("product_price_history").select("*").in("variant_id", variantIds).order("created_at", { ascending: false }).limit(30) : Promise.resolve({ data: [] }),
    sb.from("reviews").select("id, author_name, rating, title, body, status, verified_purchase, created_at").eq("product_id", id).order("created_at", { ascending: false }).limit(30),
    can("media.write") ? sb.from("media_assets").select("id, url, alt, is_placeholder").is("deleted_at", null).like("mime_type", "image/%").order("created_at", { ascending: false }).limit(24) : Promise.resolve({ data: [] }),
    p.product_type === "bundle" ? sb.from("product_variants").select("id, name, sku, products!product_variants_product_id_fkey(name, product_type)").eq("is_active", true).order("sku") : Promise.resolve({ data: [] }),
  ]);
  const stock = new Map(((avail ?? []) as { variant_id: string; available: number }[]).map((a) => [a.variant_id, a.available]));
  const vName = new Map(variants.map((v) => [v.id, `${v.name} (${v.sku})`]));
  const nutritionText = Object.entries((p.nutrition ?? {}) as Record<string, string>).map(([k, v]) => `${k}: ${v}`).join("\n");
  const sectionsText = ((p.content_sections ?? []) as { title: string; body: string }[]).map((s) => `## ${s.title}\n${s.body}`).join("\n\n");
  const seo = (p.seo ?? {}) as { title?: string; description?: string };
  const cfg = (p.bundle_config ?? {}) as { mode?: string; pick_count?: number; eligible_variant_ids?: string[] };
  const comps = new Map(((p.bundle_components ?? []) as { variant_id: string; quantity: number }[]).map((c) => [c.variant_id, c.quantity]));
  const bundleChoices = ((allVariants ?? []) as unknown as { id: string; name: string; sku: string; products: { name: string; product_type: string } }[]).filter((v) => v.products.product_type !== "bundle");
  const write = can("products.write");

  return (
    <>
      <PageHeader title={p.name} back={{ href: "/admin/products", label: "Products" }}
        description={`/${p.slug}${p.is_demo ? " · seeded demo data — replace with verified product information before launch" : ""}`}
        actions={<>
          <StatusBadge status={p.status === "active" ? "published" : p.status} />
          {p.status === "active" && <Button asChild size="sm" variant="ghost"><Link href={`/products/${p.slug}`} target="_blank">View on store ↗</Link></Button>}
          {can("products.publish") && p.status !== "active" && <ActionButton size="sm" action={setProductStatusAction.bind(null, id, "active")}>Publish</ActionButton>}
          {can("products.publish") && p.status === "active" && <ActionButton size="sm" variant="outline" confirm="Unpublish? It disappears from the storefront." action={setProductStatusAction.bind(null, id, "draft")}>Unpublish</ActionButton>}
          {can("products.publish") && p.status !== "archived" && <ActionButton size="sm" variant="ghost" confirm="Archive this product?" action={setProductStatusAction.bind(null, id, "archived")}>Archive</ActionButton>}
          {can("products.publish") && p.status === "draft" && <ActionButton size="sm" variant="danger" confirm="Delete this draft permanently?" action={deleteDraftProductAction.bind(null, id)}>Delete draft</ActionButton>}
        </>} />

      <div className="grid gap-6 xl:grid-cols-[1fr_24rem]">
        <div className="space-y-6">
          <Panel title="Details">
            <AdminForm action={updateProductAction.bind(null, id)} reset={false} className="grid gap-4 sm:grid-cols-2">
              <fieldset disabled={!write} className="contents">
                <div><label className="label" htmlFor="name">Name</label><input id="name" name="name" defaultValue={p.name} required className={input} /></div>
                <div><label className="label" htmlFor="slug">Slug</label><input id="slug" name="slug" defaultValue={p.slug} required className={input} /></div>
                <div><label className="label" htmlFor="category_id">Category</label><select id="category_id" name="category_id" defaultValue={p.category_id ?? ""} className={input}><option value="">None</option>{(cats ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
                <div><label className="label" htmlFor="tags">Tags</label><input id="tags" name="tags" defaultValue={(p.tags ?? []).join(", ")} placeholder="comma separated" className={input} /></div>
                <div className="sm:col-span-2"><label className="label" htmlFor="short_description">Short description</label><textarea id="short_description" name="short_description" defaultValue={p.short_description ?? ""} rows={2} maxLength={300} className={input} /></div>
                <div className="sm:col-span-2"><label className="label" htmlFor="description">Description (Markdown)</label><textarea id="description" name="description" defaultValue={p.description ?? ""} rows={6} className={input} /></div>
                <div><label className="label" htmlFor="ingredients">Ingredients</label><textarea id="ingredients" name="ingredients" defaultValue={p.ingredients ?? ""} rows={3} className={input} /></div>
                <div><label className="label" htmlFor="allergens">Allergens</label><textarea id="allergens" name="allergens" defaultValue={p.allergens ?? ""} rows={3} className={input} /></div>
                <div>
                  <label className="label" htmlFor="nutrition">Nutrition (one “Name: value” per line)</label>
                  <textarea id="nutrition" name="nutrition" defaultValue={nutritionText} rows={5} placeholder={"Energy: …\nProtein: …"} className={input} />
                  <p className="mt-1 text-xs text-ink-muted">Enter only values from laboratory analysis or the verified label. Leave blank if unknown — the store then shows “available on request”.</p>
                </div>
                <div className="space-y-4">
                  <div><label className="label" htmlFor="storage_instructions">Storage</label><input id="storage_instructions" name="storage_instructions" defaultValue={p.storage_instructions ?? ""} className={input} /></div>
                  <div><label className="label" htmlFor="shelf_life">Shelf life</label><input id="shelf_life" name="shelf_life" defaultValue={p.shelf_life ?? ""} className={input} /></div>
                </div>
                <div className="sm:col-span-2"><label className="label" htmlFor="content_sections">Extra sections (start each with “## Title”)</label><textarea id="content_sections" name="content_sections" defaultValue={sectionsText} rows={4} className={input} /></div>
                <div><label className="label" htmlFor="min_order_qty">Min order qty</label><input id="min_order_qty" name="min_order_qty" type="number" min={1} defaultValue={p.min_order_qty} className={input} /></div>
                <div><label className="label" htmlFor="max_order_qty">Max order qty</label><input id="max_order_qty" name="max_order_qty" type="number" min={1} defaultValue={p.max_order_qty ?? ""} className={input} /></div>
                <div className="flex flex-wrap gap-x-6 gap-y-2 sm:col-span-2 text-sm">
                  {([["requires_cold_chain", "Needs cold chain"], ["is_featured", "Featured on home"], ["subscription_eligible", "Available on subscription"], ["araf_eligible", "Eligible for Pay with ARAF"]] as const).map(([k, l]) => (
                    <label key={k} className="flex items-center gap-2"><input type="checkbox" name={k} defaultChecked={Boolean(p[k])} className="size-4 accent-plum" />{l}</label>
                  ))}
                </div>
                <div><label className="label" htmlFor="featured_position">Featured order</label><input id="featured_position" name="featured_position" type="number" defaultValue={p.featured_position ?? ""} className={input} /></div>
                <div />
                <div><label className="label" htmlFor="seo_title">SEO title</label><input id="seo_title" name="seo_title" defaultValue={seo.title ?? ""} maxLength={70} className={input} /></div>
                <div><label className="label" htmlFor="seo_description">SEO description</label><input id="seo_description" name="seo_description" defaultValue={seo.description ?? ""} maxLength={170} className={input} /></div>
                {write && <div className="sm:col-span-2"><Submit>Save details</Submit></div>}
              </fieldset>
            </AdminForm>
          </Panel>

          <Panel title="Variants & pricing">
            {!can("pricing.write") && <p className="mb-4 rounded-lg bg-cream p-3 text-sm text-ink-muted">You can edit variant details. Price fields are read-only without the pricing permission.</p>}
            <div className="space-y-4">
              {[...variants, null].map((v) => (
                <AdminForm key={v?.id ?? "new"} action={saveVariantAction.bind(null, id, v?.id ?? null)} reset={!v} className="grid gap-3 rounded-xl p-4 ring-1 ring-border sm:grid-cols-4">
                  <fieldset disabled={!write} className="contents">
                    <p className="text-sm font-semibold text-plum sm:col-span-4">{v ? <>{v.name} <span className="font-normal text-ink-muted">· {v.track_inventory ? `${stock.get(v.id) ?? 0} sellable now` : "stock not tracked"}</span></> : "Add a variant"}</p>
                    <div><label className="label" htmlFor={`n-${v?.id}`}>Name</label><input id={`n-${v?.id}`} name="name" defaultValue={v?.name} required className={input} /></div>
                    <div><label className="label" htmlFor={`s-${v?.id}`}>SKU</label><input id={`s-${v?.id}`} name="sku" defaultValue={v?.sku} required className={input} /></div>
                    <div><label className="label" htmlFor={`p-${v?.id}`}>Price (₦)</label><input id={`p-${v?.id}`} name="price" inputMode="decimal" defaultValue={v ? minorToMajorString(v.price_minor) : ""} readOnly={!can("pricing.write")} className={input} /></div>
                    <div><label className="label" htmlFor={`c-${v?.id}`}>Compare at (₦)</label><input id={`c-${v?.id}`} name="compare_at" inputMode="decimal" defaultValue={v?.compare_at_price_minor ? minorToMajorString(v.compare_at_price_minor) : ""} readOnly={!can("pricing.write")} className={input} /></div>
                    <div><label className="label" htmlFor={`k-${v?.id}`}>Unit cost (₦)</label><input id={`k-${v?.id}`} name="cost" inputMode="decimal" defaultValue={v?.cost_minor != null ? minorToMajorString(v.cost_minor) : ""} readOnly={!can("pricing.write")} className={input} /></div>
                    <div><label className="label" htmlFor={`ml-${v?.id}`}>Volume (ml)</label><input id={`ml-${v?.id}`} name="volume_ml" type="number" min={0} defaultValue={v?.volume_ml ?? ""} className={input} /></div>
                    <div><label className="label" htmlFor={`g-${v?.id}`}>Weight (g)</label><input id={`g-${v?.id}`} name="weight_grams" type="number" min={0} defaultValue={v?.weight_grams ?? ""} className={input} /></div>
                    <div><label className="label" htmlFor={`o-${v?.id}`}>Position</label><input id={`o-${v?.id}`} name="position" type="number" defaultValue={v?.position ?? variants.length} className={input} /></div>
                    <div className="flex flex-wrap items-center gap-4 text-sm sm:col-span-4">
                      <label className="flex items-center gap-2"><input type="checkbox" name="is_active" defaultChecked={v?.is_active ?? true} className="size-4 accent-plum" />Active</label>
                      <label className="flex items-center gap-2"><input type="checkbox" name="track_inventory" defaultChecked={v?.track_inventory ?? true} className="size-4 accent-plum" />Track stock (FEFO batches)</label>
                      {write && <Submit className="ml-auto">{v ? "Save variant" : "Add variant"}</Submit>}
                      {write && v && variants.length > 1 && <ActionButton size="sm" variant="ghost" confirm="Delete this variant? Variants already ordered can't be deleted — deactivate them instead." action={deleteVariantAction.bind(null, v.id)}>Delete</ActionButton>}
                    </div>
                  </fieldset>
                </AdminForm>
              ))}
            </div>
            {can("pricing.write") && variants.length > 0 && (
              <details className="mt-6 rounded-xl bg-cream/60 p-4">
                <summary className="cursor-pointer text-sm font-semibold text-plum">Schedule a price change</summary>
                <div className="mt-4 space-y-4">
                  {variants.map((v) => (
                    <AdminForm key={v.id} action={schedulePriceAction.bind(null, v.id)} className="grid items-end gap-3 sm:grid-cols-5">
                      <p className="text-sm font-medium sm:col-span-5">{v.name} — now {formatMoney(v.price_minor)}</p>
                      <div><label className="label" htmlFor={`np-${v.id}`}>New price (₦)</label><input id={`np-${v.id}`} name="new_price" inputMode="decimal" required className={input} /></div>
                      <div><label className="label" htmlFor={`nc-${v.id}`}>Compare at (₦)</label><input id={`nc-${v.id}`} name="new_compare_at" inputMode="decimal" className={input} /></div>
                      <div><label className="label" htmlFor={`at-${v.id}`}>From (Lagos time)</label><input id={`at-${v.id}`} name="effective_at" type="datetime-local" required className={input} /></div>
                      <div><label className="label" htmlFor={`r-${v.id}`}>Reason</label><input id={`r-${v.id}`} name="reason" className={input} /></div>
                      <Submit variant="outline">Schedule</Submit>
                    </AdminForm>
                  ))}
                </div>
              </details>
            )}
          </Panel>

          {p.product_type === "bundle" && (
            <Panel title="Bundle contents">
              <AdminForm action={saveBundleAction.bind(null, id)} reset={false} className="space-y-4">
                <fieldset disabled={!write} className="space-y-4">
                  <div className="flex gap-6 text-sm">
                    <label className="flex items-center gap-2"><input type="radio" name="mode" value="fixed" defaultChecked={cfg.mode !== "pick"} className="accent-plum" />Fixed contents</label>
                    <label className="flex items-center gap-2"><input type="radio" name="mode" value="pick" defaultChecked={cfg.mode === "pick"} className="accent-plum" />Customer picks</label>
                  </div>
                  <div className="max-w-40"><label className="label" htmlFor="pick_count">Pick count (pick mode)</label><input id="pick_count" name="pick_count" type="number" min={1} max={24} defaultValue={cfg.pick_count ?? 6} className={input} /></div>
                  <Table head={["Variant", "In fixed box (qty)", "Pickable"]} empty="No standard variants exist yet.">
                    {bundleChoices.map((v) => (
                      <tr key={v.id}>
                        <Td>{v.products.name} · {v.name} <span className="text-xs text-ink-muted">{v.sku}</span></Td>
                        <Td><label className="flex items-center gap-2"><input type="checkbox" name="component" value={v.id} defaultChecked={comps.has(v.id)} className="size-4 accent-plum" aria-label={`Include ${v.sku}`} /><input name={`qty_${v.id}`} type="number" min={1} max={50} defaultValue={comps.get(v.id) ?? 1} className="field !w-20 !py-1 text-sm" aria-label={`Quantity of ${v.sku}`} /></label></Td>
                        <Td><input type="checkbox" name="eligible" value={v.id} defaultChecked={cfg.eligible_variant_ids?.includes(v.id)} className="size-4 accent-plum" aria-label={`Customers may pick ${v.sku}`} /></Td>
                      </tr>
                    ))}
                  </Table>
                  {write && <Submit>Save bundle</Submit>}
                </fieldset>
              </AdminForm>
            </Panel>
          )}

          <Panel title="Reviews">
            <p className="mb-3 text-xs text-ink-muted">Only reviews submitted by customers appear here. Approve genuine reviews; never write reviews on a customer’s behalf.</p>
            {(reviews ?? []).length === 0 ? <p className="text-sm text-ink-muted">No reviews yet.</p> : (
              <ul className="divide-y divide-border">
                {(reviews ?? []).map((r) => (
                  <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                    <div className="max-w-xl"><p className="font-semibold">{"★".repeat(r.rating)}<span className="text-ink-muted">{"★".repeat(5 - r.rating)}</span> {r.title}</p><p className="mt-1">{r.body}</p><p className="mt-1 text-xs text-ink-muted">{r.author_name} · {formatDateTime(r.created_at)}{r.verified_purchase && " · verified purchase"}</p></div>
                    <div className="flex items-center gap-2"><StatusBadge status={r.status} />
                      {write && r.status !== "approved" && <ActionButton size="sm" action={moderateReviewAction.bind(null, r.id, "approved")}>Approve</ActionButton>}
                      {write && r.status !== "rejected" && <ActionButton size="sm" variant="ghost" action={moderateReviewAction.bind(null, r.id, "rejected")}>Reject</ActionButton>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Images">
            {images.some((i) => i.is_placeholder) && <p className="mb-3 rounded-lg bg-[#fdf1d8] p-3 text-xs text-[var(--color-warning)]">Placeholder artwork is shown with an “illustration” notice on the store. Replace it with real product photography before launch.</p>}
            <ul className="space-y-3">
              {images.map((img) => (
                <li key={img.id} className="rounded-xl p-3 ring-1 ring-border">
                  <div className="flex gap-3">
                    <Image src={img.url} alt={img.alt} width={72} height={72} className="size-18 shrink-0 rounded-lg object-cover" />
                    <div className="min-w-0 text-xs">
                      {img.is_featured && <span className="font-semibold text-sage">Main image · </span>}{img.is_placeholder && <span className="font-semibold text-[var(--color-warning)]">Placeholder</span>}
                      {write && (
                        <AdminForm action={updateImageAction.bind(null, img.id)} reset={false} className="mt-1 flex flex-wrap gap-2">
                          <input name="alt" defaultValue={img.alt} aria-label="Alt text" className="field !w-40 !py-1 text-xs" />
                          <input name="position" type="number" defaultValue={img.position} aria-label="Position" className="field !w-16 !py-1 text-xs" />
                          <Submit variant="ghost" className="!h-7 !px-2 text-xs">Save</Submit>
                        </AdminForm>
                      )}
                    </div>
                  </div>
                  {write && <div className="mt-2 flex gap-2">
                    {!img.is_featured && <ActionButton size="sm" variant="ghost" action={featureImageAction.bind(null, id, img.id)}>Make main</ActionButton>}
                    <ActionButton size="sm" variant="ghost" confirm="Remove this image from the product?" action={removeImageAction.bind(null, img.id)}>Remove</ActionButton>
                  </div>}
                </li>
              ))}
            </ul>
            {write && can("media.write") && (
              <AdminForm action={uploadProductImageAction.bind(null, id)} className="mt-5 space-y-3 border-t border-border pt-4">
                <div><label className="label" htmlFor="files">Upload images</label><input id="files" name="files" type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif" required className="block w-full text-sm" /></div>
                <div><label className="label" htmlFor="alt">Alt text</label><input id="alt" name="alt" required minLength={3} placeholder="e.g. 500ml tub of strawberry yoghurt" className={input} /></div>
                <label className="flex items-start gap-2 text-xs"><input type="checkbox" name="source" value="business_photo" className="mt-0.5 size-4 accent-plum" />These are genuine photographs of our actual product.</label>
                <Submit>Upload</Submit>
              </AdminForm>
            )}
            {write && (library ?? []).length > 0 && (
              <AdminForm action={attachMediaAction.bind(null, id)} className="mt-4 space-y-2 border-t border-border pt-4">
                <label className="label" htmlFor="media_id">Or add from the media library</label>
                <select id="media_id" name="media_id" className={input}>{(library ?? []).map((m) => <option key={m.id} value={m.id}>{(m.alt || m.url.split("/").pop())?.slice(0, 60)}{m.is_placeholder ? " (placeholder)" : ""}</option>)}</select>
                <Submit variant="outline">Add image</Submit>
              </AdminForm>
            )}
          </Panel>

          <Panel title="Price history">
            {(history ?? []).length === 0 ? <p className="text-sm text-ink-muted">No changes recorded.</p> : (
              <ul className="space-y-2 text-xs">
                {(history ?? []).map((h) => (
                  <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                    <span><span className="font-medium">{vName.get(h.variant_id) ?? "Variant"}</span>: {h.old_price_minor != null ? formatMoney(h.old_price_minor) : "—"} → {formatMoney(h.new_price_minor)}<br /><span className="text-ink-muted">{h.status === "scheduled" ? "from " : ""}{formatDateTime(h.effective_at)}{h.reason ? ` · ${h.reason}` : ""}</span></span>
                    <span className="flex items-center gap-1"><StatusBadge status={h.status} />{h.status === "scheduled" && can("pricing.write") && <ActionButton size="sm" variant="ghost" className="!h-7 !px-2 text-xs" action={cancelScheduledPriceAction.bind(null, h.id)}>Cancel</ActionButton>}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
