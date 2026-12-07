import Link from "next/link";
import { staffDb } from "@/lib/admin/data";
import { formatDateTime } from "@/lib/utils";
import { PageHeader, Panel, Table, Td } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { StatusBadge } from "@/components/common/status-badge";
import { createPageAction } from "@/app/admin/_actions/content";
import { BrandForm, AnnouncementForm, SeoForm, SocialForm } from "@/app/admin/settings/sections";

export const metadata = { title: "Website" };

export default async function WebsitePage() {
  const { sb } = await staffDb("content.write", "/admin/website");
  const [{ data: pages }, { data: settings }] = await Promise.all([
    sb.from("content_pages").select("id, slug, title, kind, status, published_version, published_at, updated_at").order("kind").order("title"),
    sb.from("site_settings").select("key, value").in("key", ["brand", "announcement", "seo", "social"]),
  ]);
  const v = Object.fromEntries((settings ?? []).map((r) => [r.key, (r.value ?? {}) as Record<string, unknown>]));
  const href = (p: { slug: string; kind: string }) => (p.kind === "home" ? "/" : p.kind === "blog" ? `/blog/${p.slug}` : `/${p.slug}`);
  return (
    <>
      <PageHeader title="Website" description="Edit pages block by block. Changes are drafts until you publish; every publish is versioned and can be restored." />
      <Table head={["Page", "Type", "Status", "Last change", ""]}>
        {(pages ?? []).map((p) => (
          <tr key={p.id}>
            <Td><Link href={`/admin/website/pages/${p.id}`} className="font-semibold text-plum hover:underline">{p.title}</Link><span className="block text-xs text-ink-muted">{href(p)}</span></Td>
            <Td className="capitalize">{p.kind}</Td>
            <Td><StatusBadge status={p.status} />{p.published_version && <span className="ml-1 text-xs text-ink-muted">v{p.published_version}</span>}</Td>
            <Td className="text-ink-muted">{formatDateTime(p.updated_at)}</Td>
            <Td>{p.status === "published" && <a href={href(p)} target="_blank" rel="noreferrer" className="text-xs font-semibold text-plum underline">View ↗</a>}</Td>
          </tr>
        ))}
      </Table>
      <Panel title="New page or blog post" className="mt-6">
        <AdminForm action={createPageAction} className="grid items-end gap-3 sm:grid-cols-[2fr_1fr_1fr_auto]">
          <div><label className="label" htmlFor="title">Title</label><input id="title" name="title" required className="field !py-2 text-sm" /></div>
          <div><label className="label" htmlFor="slug">Slug</label><input id="slug" name="slug" placeholder="from title" className="field !py-2 text-sm" /></div>
          <div><label className="label" htmlFor="kind">Type</label><select id="kind" name="kind" className="field !py-2 text-sm"><option value="page">Page</option><option value="blog">Blog post</option><option value="policy">Policy</option></select></div>
          <Submit>Create</Submit>
        </AdminForm>
      </Panel>
      <h2 className="mb-4 mt-10 font-display text-2xl text-plum">Brand & site-wide</h2>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Brand" className="lg:col-span-2"><BrandForm value={v.brand ?? {}} /></Panel>
        <Panel title="Announcement bar"><AnnouncementForm value={v.announcement ?? {}} /></Panel>
        <Panel title="Default SEO"><SeoForm value={v.seo ?? {}} /></Panel>
        <Panel title="Social links" className="lg:col-span-2"><SocialForm value={v.social ?? {}} /></Panel>
      </div>
    </>
  );
}
