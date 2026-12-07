import type { Metadata } from "next";
import { Suspense } from "react";
import { CatalogueListing, ListingSkeleton } from "@/components/store/catalogue-listing";
import { Breadcrumbs } from "@/components/store/breadcrumbs";

export const metadata: Metadata = {
  title: "Shop",
  description: "Shop fresh cultured yoghurt, Greek yoghurt and bundles, delivered cold across Lagos.",
  alternates: { canonical: "/shop" },
};

export default function ShopPage({ searchParams }: PageProps<"/shop">) {
  return (
    <div className="container-page py-10 sm:py-14">
      <Breadcrumbs items={[{ href: "/", label: "Home" }, { label: "Shop" }]} />
      <header className="mb-10 mt-6 max-w-2xl">
        <p className="eyebrow">The full range</p>
        <h1 className="display-lg mt-3">Shop everything</h1>
      </header>
      <Suspense fallback={<ListingSkeleton />}>
        <CatalogueListing searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
