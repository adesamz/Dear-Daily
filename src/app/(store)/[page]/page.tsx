import { Suspense } from "react";
import { PageFallback } from "@/components/store/page-fallback";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedPage } from "@/lib/catalogue";
import { Blocks } from "@/components/store/blocks";
import { Breadcrumbs } from "@/components/store/breadcrumbs";

/**
 * CMS-managed content pages (about, faq, privacy, terms, delivery-policy, refund-policy and any page created
 * in Admin → Website). Static routes such as /shop take precedence over this dynamic segment.
 */
const RESERVED = new Set(["home"]);

export async function generateStaticParams() {
  return ["about", "faq", "privacy", "terms", "delivery-policy", "refund-policy"].map((page) => ({ page }));
}

async function load(slug: string) {
  if (RESERVED.has(slug)) return null;
  const page = await getPublishedPage(slug);
  return page && page.kind !== "blog" ? page : null;
}

export async function generateMetadata({ params }: PageProps<"/[page]">): Promise<Metadata> {
  const page = await load((await params).page);
  if (!page) return {};
  return { title: page.seo?.title ?? page.title, description: page.seo?.description ?? page.excerpt ?? undefined, alternates: { canonical: `/${page.slug}` } };
}

export default function ContentPage(props: PageProps<"/[page]">) {
  // Await params inside Suspense: required for runtime regeneration and unlisted slugs (partial prefetching).
  return (
    <Suspense fallback={<PageFallback />}>
      <ContentPageContent params={props.params} />
    </Suspense>
  );
}

async function ContentPageContent({ params }: Pick<PageProps<"/[page]">, "params">) {
  const page = await load((await params).page);
  if (!page) notFound();
  const hasHero = page.blocks[0]?.type === "hero";
  return (
    <>
      {!hasHero && (
        <header className="container-page max-w-3xl pt-10 sm:pt-14">
          <Breadcrumbs items={[{ href: "/", label: "Home" }, { label: page.title }]} />
          <h1 className="display-lg mt-6">{page.title}</h1>
          {page.excerpt && <p className="mt-4 text-lg text-ink-muted">{page.excerpt}</p>}
        </header>
      )}
      <Blocks blocks={page.blocks} />
    </>
  );
}
