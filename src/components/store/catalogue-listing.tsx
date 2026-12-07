import { Suspense } from "react";
import { getFilterableAttributes, queryProducts, type ProductQuery } from "@/lib/catalogue";
import { getAvailability } from "@/lib/availability";
import { ProductGrid } from "./product-card";
import { FilterSidebar, ShopToolbar } from "./shop-filters";
import { Skeleton } from "@/components/ui/skeleton";

type SP = Record<string, string | string[] | undefined>;
const SORTS = ["featured", "newest", "price-asc", "price-desc", "name"] as const;

export function parseQuery(sp: SP, attrSlugs: string[], category?: string): ProductQuery {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : (sp[k] as string | undefined));
  const sort = one("sort");
  const filters: Record<string, string[]> = {};
  for (const slug of attrSlugs) {
    const v = sp[slug];
    if (v) filters[slug] = (Array.isArray(v) ? v : [v]).slice(0, 20);
  }
  return {
    category,
    q: one("q")?.slice(0, 80),
    sort: SORTS.includes(sort as (typeof SORTS)[number]) ? (sort as ProductQuery["sort"]) : "featured",
    filters,
  };
}

async function Availability({ products }: { products: Awaited<ReturnType<typeof queryProducts>> }) {
  const availability = await getAvailability(products.flatMap((p) => p.variants.map((v) => v.id)));
  return <ProductGrid products={products} availability={availability} priorityCount={4} />;
}

export async function CatalogueListing({ searchParams, category }: { searchParams: Promise<SP>; category?: string }) {
  const [sp, attributes] = await Promise.all([searchParams, getFilterableAttributes()]);
  const query = parseQuery(sp, attributes.map((a) => a.slug), category);
  const products = await queryProducts(query);
  const attrs = attributes.filter((a) => a.attribute_values.length > 0);
  return (
    <div className="grid gap-10 lg:grid-cols-[15rem_1fr]">
      <FilterSidebar attributes={attrs} />
      <div>
        <ShopToolbar attributes={attrs} count={products.length} />
        {products.length === 0 ? (
          <div className="rounded-[1.5rem] bg-white p-12 text-center ring-1 ring-border">
            <p className="font-display text-2xl text-plum">Nothing matches just yet</p>
            <p className="mt-2 text-ink-muted">Try removing a filter or searching for something else.</p>
          </div>
        ) : (
          <Suspense fallback={<ProductGrid products={products} priorityCount={4} />}>
            <Availability products={products} />
          </Suspense>
        )}
      </div>
    </div>
  );
}

export function ListingSkeleton() {
  return (
    <div className="grid gap-10 lg:grid-cols-[15rem_1fr]">
      <div className="hidden space-y-4 lg:block">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i}><Skeleton className="aspect-[4/5] !rounded-[1.5rem]" /><Skeleton className="mt-4 h-5 w-3/4" /><Skeleton className="mt-2 h-4 w-1/3" /></div>
        ))}
      </div>
    </div>
  );
}
