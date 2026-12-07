import Link from "next/link";
import Image from "next/image";
import { staffDb, one, pageOf, likeSafe } from "@/lib/admin/data";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { PageHeader, Table, Td, FilterBar } from "@/components/admin/ui";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Products" };
const PAGE = 40;

type Row = {
  id: string; name: string; slug: string; status: string; product_type: string; is_demo: boolean; updated_at: string;
  category: { name: string } | null;
  product_variants: { id: string; price_minor: number; is_active: boolean }[];
  product_images: { url: string; is_featured: boolean; is_placeholder: boolean }[];
};

export default async function ProductsPage({ searchParams }: PageProps<"/admin/products">) {
  const sp = await searchParams;
  const { sb, viewer } = await staffDb("products.read", "/admin/products");
  const page = pageOf(sp);
  const q = likeSafe(one(sp.q) ?? "");
  const status = one(sp.status);
  const category = one(sp.category);
  const [{ data: cats }] = await Promise.all([sb.from("categories").select("id, name").order("position")]);
  let query = sb
    .from("products")
    .select("id, name, slug, status, product_type, is_demo, updated_at, category:categories(name), product_variants!product_variants_product_id_fkey(id, price_minor, is_active), product_images(url, is_featured, is_placeholder)", { count: "exact" });
  if (q) query = query.or(`name.ilike.%${q}%,slug.ilike.%${q}%`);
  if (status) query = query.eq("status", status);
  if (category) query = query.eq("category_id", category);
  const { data, count } = await query.order("updated_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  const rows = (data ?? []) as unknown as Row[];
  const qs = (p: number) => { const u = new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === "string") as [string, string][]); u.set("page", String(p)); return `?${u}`; };

  return (
    <>
      <PageHeader title="Products" description={`${count ?? 0} products. Only published products appear on the storefront.`}
        actions={viewer.permissions.has("products.write") && <Button asChild size="sm"><Link href="/admin/products/new">New product</Link></Button>} />
      <FilterBar>
        <input name="q" defaultValue={one(sp.q)} placeholder="Name or slug" className="field !w-64 !py-2 text-sm" aria-label="Search products" />
        <select name="status" defaultValue={status ?? ""} className="field !w-auto !py-2 text-sm" aria-label="Status"><option value="">All statuses</option><option value="active">Published</option><option value="draft">Draft</option><option value="archived">Archived</option></select>
        <select name="category" defaultValue={category ?? ""} className="field !w-auto !py-2 text-sm" aria-label="Category"><option value="">All categories</option>{(cats ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <Button type="submit" size="sm">Filter</Button>
      </FilterBar>
      <Table head={["", "Product", "Category", "Price", "Status", "Updated"]} empty="No products match.">
        {rows.map((p) => {
          const img = p.product_images.find((i) => i.is_featured) ?? p.product_images[0];
          const prices = p.product_variants.filter((v) => v.is_active).map((v) => v.price_minor);
          const min = prices.length ? Math.min(...prices) : null;
          const max = prices.length ? Math.max(...prices) : null;
          return (
            <tr key={p.id}>
              <Td className="w-16">{img ? <Image src={img.url} alt="" width={48} height={48} className="size-12 rounded-lg object-cover ring-1 ring-border" /> : <span className="block size-12 rounded-lg bg-cream" />}</Td>
              <Td>
                <Link href={`/admin/products/${p.id}`} className="font-semibold text-plum hover:underline">{p.name}</Link>
                <span className="block text-xs text-ink-muted">/{p.slug}{p.product_type === "bundle" && " · bundle"}{p.is_demo && " · demo data"}{img?.is_placeholder && " · placeholder image"}</span>
              </Td>
              <Td className="text-ink-muted">{p.category?.name ?? "—"}</Td>
              <Td className="tabular-nums">{min === null ? "—" : min === max ? formatMoney(min) : `${formatMoney(min)}–${formatMoney(max)}`}</Td>
              <Td><StatusBadge status={p.status === "active" ? "published" : p.status} /></Td>
              <Td className="text-ink-muted">{formatDate(p.updated_at)}</Td>
            </tr>
          );
        })}
      </Table>
      <div className="mt-4 flex justify-between text-sm">
        {page > 1 ? <Link href={qs(page - 1)} className="font-semibold text-plum">← Previous</Link> : <span />}
        {(count ?? 0) > page * PAGE && <Link href={qs(page + 1)} className="font-semibold text-plum">Next →</Link>}
      </div>
      <p className="mt-6 text-xs text-ink-muted">Tip: bundles take their stock from their component variants.</p>
    </>
  );
}
