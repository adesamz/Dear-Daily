import { Suspense } from "react";
import { PageFallback } from "@/components/store/page-fallback";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import { getBlogPosts, getPublishedPage } from "@/lib/catalogue";
import { Blocks } from "@/components/store/blocks";
import { Breadcrumbs } from "@/components/store/breadcrumbs";
import { formatDate } from "@/lib/utils";

export async function generateStaticParams() {
  const posts = await getBlogPosts();
  return posts.length ? posts.map((p) => ({ slug: p.slug })) : [{ slug: "__none" }];
}

async function load(slug: string) {
  const page = await getPublishedPage(slug);
  return page?.kind === "blog" ? page : null;
}

export async function generateMetadata({ params }: PageProps<"/blog/[slug]">): Promise<Metadata> {
  const p = await load((await params).slug);
  return p ? { title: p.seo?.title ?? p.title, description: p.seo?.description ?? p.excerpt ?? undefined, alternates: { canonical: `/blog/${p.slug}` } } : {};
}

export default function BlogPost(props: PageProps<"/blog/[slug]">) {
  // Await params inside Suspense: required for runtime regeneration and unlisted slugs (partial prefetching).
  return (
    <Suspense fallback={<PageFallback />}>
      <BlogPostContent params={props.params} />
    </Suspense>
  );
}

async function BlogPostContent({ params }: Pick<PageProps<"/blog/[slug]">, "params">) {
  const p = await load((await params).slug);
  if (!p) notFound();
  return (
    <article>
      <header className="container-page max-w-3xl pt-12">
        <Breadcrumbs items={[{ href: "/", label: "Home" }, { href: "/blog", label: "Journal" }, { label: p.title }]} />
        <p className="mt-6 text-sm text-ink-muted">{formatDate(p.published_at)}</p>
        <h1 className="display-lg mt-2">{p.title}</h1>
        {p.excerpt && <p className="mt-4 text-lg text-ink-muted">{p.excerpt}</p>}
      </header>
      {p.cover_image_url && (
        <div className="container-page mt-10"><div className="relative aspect-[16/8] overflow-hidden rounded-[2rem]"><Image src={p.cover_image_url} alt="" fill priority sizes="100vw" className="object-cover" /></div></div>
      )}
      <Blocks blocks={p.blocks} />
    </article>
  );
}
