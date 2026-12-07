import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { getAllActiveProducts } from "@/lib/catalogue";
import { ProductGrid } from "@/components/store/product-card";

export const metadata = { title: "Wishlist", robots: { index: false } };

export default async function WishlistPage() {
  const viewer = await requireUser("/account/wishlist");
  const sb = await createClient();
  const [{ data }, all] = await Promise.all([sb.from("wishlists").select("product_id").eq("user_id", viewer.id), getAllActiveProducts()]);
  const ids = new Set((data ?? []).map((w) => w.product_id));
  const products = all.filter((p) => ids.has(p.id));
  return (
    <div>
      <h1 className="display-md mb-8">Wishlist</h1>
      {products.length ? <ProductGrid products={products} /> : <p className="text-ink-muted">Tap the heart on any product to save it here.</p>}
    </div>
  );
}
