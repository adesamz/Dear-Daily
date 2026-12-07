import Image from "next/image";
import Link from "next/link";
import { staffDb, one, pageOf } from "@/lib/admin/data";
import { formatDate, humanize } from "@/lib/utils";
import { PageHeader, Panel, FilterBar } from "@/components/admin/ui";
import { AdminForm, Submit } from "@/components/admin/forms";
import { ActionButton } from "@/components/common/action-button";
import { Button } from "@/components/ui/button";
import { uploadMediaAction, updateMediaAction, deleteMediaAction } from "@/app/admin/_actions/catalogue";

export const metadata = { title: "Media library" };
const PAGE = 36;

export default async function MediaPage({ searchParams }: PageProps<"/admin/media">) {
  const sp = await searchParams;
  const { sb } = await staffDb("media.write", "/admin/media");
  const page = pageOf(sp);
  const folder = one(sp.folder);
  let q = sb.from("media_assets").select("id, url, alt, folder, source, is_placeholder, size_bytes, width, height, mime_type, created_at", { count: "exact" }).is("deleted_at", null);
  if (folder) q = q.eq("folder", folder);
  if (one(sp.placeholders)) q = q.eq("is_placeholder", true);
  const [{ data, count }, { data: folders }] = await Promise.all([
    q.order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1),
    sb.from("media_assets").select("folder").is("deleted_at", null).limit(1000),
  ]);
  const folderList = [...new Set((folders ?? []).map((f) => f.folder))].sort();
  return (
    <>
      <PageHeader title="Media library" description={`${count ?? 0} files. Images are served publicly from the media bucket; label each one honestly (real photo, Canva design, stock or placeholder).`} />
      <Panel title="Upload" className="mb-6">
        <AdminForm action={uploadMediaAction} className="grid items-end gap-3 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
          <div><label className="label" htmlFor="files">Images (JPEG, PNG, WebP, AVIF · max 8 MB)</label><input id="files" name="files" type="file" multiple required accept="image/jpeg,image/png,image/webp,image/avif" className="block w-full text-sm" /></div>
          <div><label className="label" htmlFor="alt">Alt text</label><input id="alt" name="alt" className="field !py-2 text-sm" /></div>
          <div><label className="label" htmlFor="folder">Folder</label><input id="folder" name="folder" list="folders" defaultValue="general" className="field !py-2 text-sm" /><datalist id="folders">{folderList.map((f) => <option key={f} value={f} />)}</datalist></div>
          <div><label className="label" htmlFor="source">Source</label><select id="source" name="source" className="field !py-2 text-sm"><option value="upload">Other upload</option><option value="business_photo">Our product photo</option><option value="canva">Canva design</option><option value="stock">Stock image</option><option value="generated">AI-generated</option></select></div>
          <Submit>Upload</Submit>
        </AdminForm>
      </Panel>
      <FilterBar>
        <select name="folder" defaultValue={folder ?? ""} aria-label="Folder" className="field !w-auto !py-2 text-sm"><option value="">All folders</option>{folderList.map((f) => <option key={f}>{f}</option>)}</select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="placeholders" value="1" defaultChecked={Boolean(one(sp.placeholders))} className="size-4 accent-plum" />Placeholders only</label>
        <Button type="submit" size="sm">Filter</Button>
      </FilterBar>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
        {(data ?? []).map((m) => (
          <li key={m.id} className="overflow-hidden rounded-2xl bg-white ring-1 ring-border">
            {m.mime_type.startsWith("image/") ? <Image src={m.url} alt={m.alt ?? ""} width={320} height={320} className="aspect-square w-full object-cover" /> : <div className="grid aspect-square place-items-center bg-cream text-xs">{m.mime_type}</div>}
            <div className="space-y-2 p-3 text-xs">
              <p className="text-ink-muted">{m.folder} · {humanize(m.source)}{m.is_placeholder && <span className="font-semibold text-[var(--color-warning)]"> · placeholder</span>} · {Math.round(m.size_bytes / 1024)} KB · {formatDate(m.created_at)}</p>
              <AdminForm action={updateMediaAction.bind(null, m.id)} reset={false} className="flex gap-1"><input name="alt" defaultValue={m.alt ?? ""} aria-label="Alt text" placeholder="Alt text" className="field !py-1 text-xs" /><Submit variant="ghost" className="!h-8 !px-2 text-xs">Save</Submit></AdminForm>
              <div className="flex gap-2"><a href={m.url} target="_blank" rel="noreferrer" className="font-semibold text-plum hover:underline">Open</a><ActionButton size="sm" variant="ghost" className="!h-7 !px-2 text-xs" confirm="Delete this file?" action={deleteMediaAction.bind(null, m.id)}>Delete</ActionButton></div>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex justify-between text-sm">
        {page > 1 ? <Link href={`?page=${page - 1}${folder ? `&folder=${folder}` : ""}`} className="font-semibold text-plum">← Previous</Link> : <span />}
        {(count ?? 0) > page * PAGE && <Link href={`?page=${page + 1}${folder ? `&folder=${folder}` : ""}`} className="font-semibold text-plum">Next →</Link>}
      </div>
    </>
  );
}
