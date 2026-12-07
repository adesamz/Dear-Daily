import type { Metadata } from "next";
import { getPublishedPage, getSiteSettings } from "@/lib/catalogue";
import { Blocks } from "@/components/store/blocks";

export async function generateMetadata(): Promise<Metadata> {
  const [page, settings] = await Promise.all([getPublishedPage("home"), getSiteSettings()]);
  return {
    title: { absolute: page?.seo?.title ?? settings.seo.title },
    description: page?.seo?.description ?? settings.seo.description,
    alternates: { canonical: "/" },
  };
}

export default async function HomePage() {
  const page = await getPublishedPage("home");
  if (!page) {
    return (
      <section className="container-page py-32 text-center">
        <h1 className="display-lg">Coming soon</h1>
        <p className="mt-4 text-ink-muted">The homepage hasn&apos;t been published yet.</p>
      </section>
    );
  }
  return <Blocks blocks={page.blocks} />;
}
