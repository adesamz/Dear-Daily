import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Blocks } from "@/components/store/blocks";

export const metadata = { title: "Draft preview", robots: { index: false, follow: false } };

/** Staff-only preview of a page's current (unpublished) draft blocks. */
export default function PreviewPage({ params }: PageProps<"/preview/[id]">) {
  return <Suspense fallback={<div className="container-page py-20"><div className="skeleton h-64" /></div>}><Preview params={params} /></Suspense>;
}

async function Preview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  await requirePermission("content.write", `/preview/${id}`);
  const sb = await createClient();
  const [{ data: page }, { data: blocks }] = await Promise.all([
    sb.from("content_pages").select("title, kind").eq("id", id).maybeSingle(),
    sb.from("content_blocks").select("id, type, data").eq("page_id", id).eq("is_visible", true).order("position").order("id"),
  ]);
  if (!page) notFound();
  return (
    <>
      <div role="status" className="sticky top-0 z-50 bg-berry px-4 py-2 text-center text-sm font-semibold text-white">Draft preview of “{page.title}” — not yet published</div>
      {blocks?.[0]?.type !== "hero" && <h1 className="display-lg container-page mt-10">{page.title}</h1>}
      <Blocks blocks={(blocks ?? []) as never} />
    </>
  );
}
