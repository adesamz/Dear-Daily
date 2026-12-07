import type { Metadata } from "next";
import { queryProducts } from "@/lib/catalogue";
import { ProductGrid } from "@/components/store/product-card";
import { Breadcrumbs } from "@/components/store/breadcrumbs";

export const metadata: Metadata = { title: "Bundles & boxes", description: "Build your own box or choose a ready-made bundle.", alternates: { canonical: "/bundles" } };

export default async function BundlesPage() {
  const bundles = (await queryProducts({})).filter((p) => p.product_type === "bundle");
  return (
    <div className="container-page py-10 sm:py-14">
      <Breadcrumbs items={[{ href: "/", label: "Home" }, { label: "Bundles" }]} />
      <header className="mb-10 mt-6 max-w-2xl">
        <p className="eyebrow">Better together</p>
        <h1 className="display-lg mt-3">Bundles & boxes</h1>
        <p className="mt-4 text-lg text-ink-muted">Pick your favourites into a discovery box, or stock the fridge with a ready-made family bundle.</p>
      </header>
      {bundles.length ? <ProductGrid products={bundles} priorityCount={4} /> : <p className="text-ink-muted">No bundles are available right now.</p>}
    </div>
  );
}
