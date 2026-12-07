import { notFound } from "next/navigation";
import { staffDb } from "@/lib/admin/data";
import { formatDateTime, humanize } from "@/lib/utils";
import { PageHeader, Panel } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { ActionButton } from "@/components/common/action-button";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import {
  savePageMetaAction, saveBlockAction, addBlockAction, moveBlockAction, deleteBlockAction, publishPageAction,
  unpublishPageAction, restoreVersionAction, deletePageAction,
} from "@/app/admin/_actions/content";

export const metadata = { title: "Edit page" };
const TYPES = ["hero", "image_text", "rich_text", "product_collection", "category_grid", "promo_banner", "brand_story", "freshness", "flavour_discovery", "bundle_builder", "subscription", "faq", "newsletter", "video", "cta", "testimonials", "social"];
const input = "field !py-2 text-sm";

export default async function EditContentPage({ params }: PageProps<"/admin/website/pages/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { sb } = await staffDb("content.write", `/admin/website/pages/${id}`);
  const [{ data: page }, { data: blocks }, { data: versions }] = await Promise.all([
    sb.from("content_pages").select("*").eq("id", id).maybeSingle(),
    sb.from("content_blocks").select("*").eq("page_id", id).order("position").order("id"),
    sb.from("content_versions").select("version, created_at").eq("page_id", id).order("version", { ascending: false }).limit(10),
  ]);
  if (!page) notFound();
  const seo = (page.seo ?? {}) as { title?: string; description?: string };
  return (
    <>
      <PageHeader title={page.title} back={{ href: "/admin/website", label: "Website" }} description={`${humanize(page.kind)} · ${page.kind === "home" ? "/" : page.kind === "blog" ? `/blog/${page.slug}` : `/${page.slug}`}`}
        actions={<>
          <StatusBadge status={page.status} />
          <Button asChild size="sm" variant="ghost"><a href={`/preview/${page.id}`} target="_blank" rel="noreferrer">Preview draft ↗</a></Button>
          <ActionButton size="sm" confirm="Publish this page? The live site updates immediately." action={publishPageAction.bind(null, id)}>Publish</ActionButton>
          {page.status === "published" && page.kind !== "home" && <ActionButton size="sm" variant="outline" confirm="Take this page off the site?" action={unpublishPageAction.bind(null, id)}>Unpublish</ActionButton>}
          {page.status !== "published" && !["home", "policy"].includes(page.kind) && <ActionButton size="sm" variant="danger" confirm="Delete this page?" action={deletePageAction.bind(null, id)}>Delete</ActionButton>}
        </>} />
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          {(blocks ?? []).map((b, i) => (
            <Panel key={b.id} title={`${i + 1}. ${humanize(b.type)}`} actions={<div className="flex gap-1">
              <ActionButton size="sm" variant="ghost" disabled={i === 0} aria-label="Move up" action={moveBlockAction.bind(null, id, b.id, -1)}>↑</ActionButton>
              <ActionButton size="sm" variant="ghost" disabled={i === (blocks ?? []).length - 1} aria-label="Move down" action={moveBlockAction.bind(null, id, b.id, 1)}>↓</ActionButton>
              <ActionButton size="sm" variant="ghost" confirm="Remove this block?" action={deleteBlockAction.bind(null, b.id)}>Remove</ActionButton>
            </div>}>
              <AdminForm action={saveBlockAction.bind(null, id, b.id)} reset={false} className="space-y-3">
                <label className="sr-only" htmlFor={`data-${b.id}`}>Block content (JSON)</label>
                <textarea id={`data-${b.id}`} name="data" defaultValue={JSON.stringify(b.data, null, 2)} rows={Math.min(24, Math.max(6, JSON.stringify(b.data, null, 2).split("\n").length + 1))} spellCheck={false} className="field !py-2 font-mono text-xs" />
                {b.type === "testimonials" && (
                  <label className="flex items-start gap-2 rounded-lg bg-[#fdf1d8] p-3 text-xs"><input type="checkbox" name="genuine" defaultChecked={b.data?.verified_genuine === true} className="mt-0.5 size-4 accent-plum" />I confirm these are genuine words from real customers, attributed accurately, and we have their permission to publish them. (The block stays hidden until confirmed.)</label>
                )}
                <div className="flex flex-wrap items-center gap-4 text-sm">
                  <label className="flex items-center gap-2"><input type="checkbox" name="is_visible" defaultChecked={b.is_visible} className="size-4 accent-plum" />Visible</label>
                  <input type="hidden" name="position" value={b.position} />
                  <Submit>Save block</Submit>
                </div>
              </AdminForm>
            </Panel>
          ))}
          <Panel title="Add a block">
            <AdminForm action={addBlockAction.bind(null, id)} className="flex flex-wrap gap-2">
              <select name="type" aria-label="Block type" className={`${input} !w-auto`}>{TYPES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}</select>
              <Submit variant="outline">Add</Submit>
            </AdminForm>
            <p className="mt-3 text-xs text-ink-muted">Text fields accept Markdown where noted. Links must start with “/” or “https://”. Use images from the Media library and label illustrations honestly.</p>
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Page details">
            <AdminForm action={savePageMetaAction.bind(null, id)} reset={false} className="space-y-3">
              <div><label className="label" htmlFor="title">Title</label><input id="title" name="title" defaultValue={page.title} className={input} /></div>
              <div><label className="label" htmlFor="slug">Slug</label><input id="slug" name="slug" defaultValue={page.slug} readOnly={page.kind === "home"} className={input} /></div>
              <div><label className="label" htmlFor="excerpt">Excerpt</label><textarea id="excerpt" name="excerpt" defaultValue={page.excerpt ?? ""} rows={2} className={input} /></div>
              <div><label className="label" htmlFor="cover_image_url">Cover image URL</label><input id="cover_image_url" name="cover_image_url" defaultValue={page.cover_image_url ?? ""} className={input} /></div>
              <div><label className="label" htmlFor="seo_title">SEO title</label><input id="seo_title" name="seo_title" defaultValue={seo.title ?? ""} maxLength={70} className={input} /></div>
              <div><label className="label" htmlFor="seo_description">SEO description</label><textarea id="seo_description" name="seo_description" defaultValue={seo.description ?? ""} maxLength={170} rows={2} className={input} /></div>
              <Submit>Save details</Submit>
            </AdminForm>
          </Panel>
          <Panel title="Published versions">
            <ul className="space-y-2 text-sm">
              {(versions ?? []).map((v) => (
                <li key={v.version} className="flex items-center justify-between gap-2"><span>v{v.version}{v.version === page.published_version && <strong className="ml-1 text-sage">live</strong>}<span className="block text-xs text-ink-muted">{formatDateTime(v.created_at)}</span></span>
                  <ActionButton size="sm" variant="ghost" confirm={`Replace the current draft with version ${v.version}?`} action={restoreVersionAction.bind(null, id, v.version)}>Restore</ActionButton></li>
              ))}
              {!(versions ?? []).length && <li className="text-ink-muted">Never published.</li>}
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
