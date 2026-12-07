import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import { createAdminClient } from "@/lib/supabase/admin";

export const TAGS = {
  catalogue: "catalogue",
  settings: "settings",
  content: "content",
  delivery: "delivery",
  payments: "payments",
} as const;

export type Variant = {
  id: string;
  name: string;
  sku: string;
  price_minor: number;
  compare_at_price_minor: number | null;
  position: number;
  track_inventory: boolean;
  attributes: { attribute: string; value: string; slug: string }[];
};

export type ProductImage = { id: string; url: string; alt: string; position: number; is_featured: boolean; is_placeholder: boolean };

export type ProductSummary = {
  id: string;
  slug: string;
  name: string;
  short_description: string | null;
  product_type: "standard" | "bundle";
  is_featured: boolean;
  featured_position: number | null;
  is_demo: boolean;
  published_at: string | null;
  created_at: string;
  category: { id: string; name: string; slug: string } | null;
  variants: Variant[];
  images: ProductImage[];
  attributes: { attribute: string; attribute_slug: string; value: string; slug: string; swatch_color: string | null }[];
  tags: string[];
  bundle_config: { mode: "fixed" | "pick"; pick_count?: number; eligible_variant_ids?: string[]; eligible_category_id?: string } | null;
};

export type ProductDetail = ProductSummary & {
  description: string | null;
  ingredients: string | null;
  allergens: string | null;
  nutrition: Record<string, string> | null;
  storage_instructions: string | null;
  shelf_life: string | null;
  requires_cold_chain: boolean;
  min_order_qty: number;
  max_order_qty: number | null;
  content_sections: { title: string; body: string }[];
  seo: { title?: string; description?: string; image?: string };
  bundle_components: { variant_id: string; quantity: number; label: string }[];
  araf_eligible: boolean;
  subscription_eligible: boolean;
  reviews: { id: string; author_name: string; rating: number; title: string | null; body: string | null; created_at: string }[];
};

const SUMMARY_SELECT = `
  id, slug, name, short_description, product_type, bundle_config, is_featured, featured_position, is_demo, published_at, created_at, tags,
  category:categories(id, name, slug),
  variants:product_variants!product_variants_product_id_fkey(id, name, sku, price_minor, compare_at_price_minor, position, track_inventory, is_active,
    variant_attribute_values(attribute_values(value, slug, product_attributes(name)))),
  images:product_images(id, url, alt, position, is_featured, is_placeholder),
  product_attribute_values(attribute_values(value, slug, swatch_color, product_attributes(name, slug)))
`;

type RawSummary = Record<string, unknown> & {
  variants: (Variant & { is_active: boolean; variant_attribute_values: { attribute_values: { value: string; slug: string; product_attributes: { name: string } } }[] })[];
  images: ProductImage[];
  product_attribute_values: { attribute_values: { value: string; slug: string; swatch_color: string | null; product_attributes: { name: string; slug: string } } }[];
};

function shapeSummary(raw: RawSummary): ProductSummary {
  const variants = (raw.variants ?? [])
    .filter((v) => v.is_active)
    .sort((a, b) => a.position - b.position || a.price_minor - b.price_minor)
    .map((v) => ({
      id: v.id,
      name: v.name,
      sku: v.sku,
      price_minor: Number(v.price_minor),
      compare_at_price_minor: v.compare_at_price_minor === null ? null : Number(v.compare_at_price_minor),
      position: v.position,
      track_inventory: v.track_inventory,
      attributes: (v.variant_attribute_values ?? []).map((x) => ({
        attribute: x.attribute_values.product_attributes.name,
        value: x.attribute_values.value,
        slug: x.attribute_values.slug,
      })),
    }));
  const images = [...(raw.images ?? [])].sort((a, b) => Number(b.is_featured) - Number(a.is_featured) || a.position - b.position);
  return {
    ...(raw as unknown as ProductSummary),
    variants,
    images,
    attributes: (raw.product_attribute_values ?? []).map((x) => ({
      attribute: x.attribute_values.product_attributes.name,
      attribute_slug: x.attribute_values.product_attributes.slug,
      value: x.attribute_values.value,
      slug: x.attribute_values.slug,
      swatch_color: x.attribute_values.swatch_color,
    })),
  };
}

export type SiteSettings = {
  brand: { name: string; tagline: string; logo_url: string | null; favicon_url: string | null; colors: Record<string, string>; typography: string };
  announcement: { enabled: boolean; messages: string[] };
  contact: { email: string | null; phone: string | null; whatsapp: string | null; address: string | null; hours: string | null };
  social: { instagram: string | null; tiktok: string | null; x: string | null; facebook: string | null };
  seo: { title: string; description: string; og_image: string | null };
  commerce: {
    currency: string; reservation_minutes: number; guest_checkout: boolean; subscriptions_enabled: boolean;
    corporate_enabled: boolean; reviews_enabled: boolean; wishlist_enabled: boolean; min_shelf_life_days: number;
  };
  tax: { enabled: boolean; rate_bp: number; label: string; inclusive: boolean };
  bank_transfer: { bank_name: string | null; account_name: string | null; account_number: string | null; instructions: string; expiry_hours: number };
  araf: { display: boolean; min_order_minor: number | null; max_order_minor: number | null; eligible_category_ids: string[]; eligible_product_ids: string[]; disclosure: string };
};

export async function getSiteSettings(): Promise<SiteSettings> {
  "use cache";
  cacheTag(TAGS.settings);
  cacheLife("hours");
  const { data, error } = await createPublicClient().from("site_settings").select("key, value").eq("is_public", true);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((r) => [r.key, r.value])) as SiteSettings;
}

export async function getCategories() {
  "use cache";
  cacheTag(TAGS.catalogue);
  cacheLife("hours");
  const { data, error } = await createPublicClient()
    .from("categories")
    .select("id, name, slug, description, image_url, accent_color, parent_id, position, seo")
    .eq("is_active", true)
    .order("position");
  if (error) throw error;
  return data ?? [];
}

export async function getAllActiveProducts(): Promise<ProductSummary[]> {
  "use cache";
  cacheTag(TAGS.catalogue);
  cacheLife("hours");
  const { data, error } = await createPublicClient().from("products").select(SUMMARY_SELECT).eq("status", "active").order("name");
  if (error) throw error;
  return ((data ?? []) as unknown as RawSummary[]).map(shapeSummary).filter((p) => p.variants.length > 0);
}

export type ProductQuery = {
  category?: string;
  q?: string;
  sort?: "featured" | "newest" | "price-asc" | "price-desc" | "name";
  filters?: Record<string, string[]>;
  minPrice?: number;
  maxPrice?: number;
};

export function minPrice(p: ProductSummary) {
  return Math.min(...p.variants.map((v) => v.price_minor));
}

/** Filtering runs over the cached active catalogue; switch to SQL-side filtering if the catalogue grows past a few thousand items. */
export async function queryProducts(query: ProductQuery): Promise<ProductSummary[]> {
  let list = await getAllActiveProducts();
  if (query.category) list = list.filter((p) => p.category?.slug === query.category);
  if (query.q) {
    const terms = query.q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
    list = list.filter((p) => {
      const hay = [p.name, p.short_description ?? "", p.category?.name ?? "", ...p.tags, ...p.attributes.map((a) => a.value)]
        .join(" ")
        .toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }
  for (const [attr, values] of Object.entries(query.filters ?? {})) {
    if (!values.length) continue;
    list = list.filter(
      (p) =>
        p.attributes.some((a) => a.attribute_slug === attr && values.includes(a.slug)) ||
        p.variants.some((v) => v.attributes.some((a) => values.includes(a.slug))),
    );
  }
  if (query.minPrice !== undefined) list = list.filter((p) => minPrice(p) >= query.minPrice!);
  if (query.maxPrice !== undefined) list = list.filter((p) => minPrice(p) <= query.maxPrice!);
  const sorted = [...list];
  switch (query.sort) {
    case "price-asc":
      sorted.sort((a, b) => minPrice(a) - minPrice(b));
      break;
    case "price-desc":
      sorted.sort((a, b) => minPrice(b) - minPrice(a));
      break;
    case "newest":
      sorted.sort((a, b) => (b.published_at ?? b.created_at).localeCompare(a.published_at ?? a.created_at));
      break;
    case "name":
      sorted.sort((a, b) => a.name.localeCompare(b.name));
      break;
    default:
      sorted.sort((a, b) => Number(b.is_featured) - Number(a.is_featured) || (a.featured_position ?? 999) - (b.featured_position ?? 999));
  }
  return sorted;
}

export async function getFilterableAttributes() {
  "use cache";
  cacheTag(TAGS.catalogue);
  cacheLife("hours");
  const { data, error } = await createPublicClient()
    .from("product_attributes")
    .select("id, name, slug, input_type, is_variant_axis, position, attribute_values(id, value, slug, swatch_color, position)")
    .eq("is_filterable", true)
    .order("position");
  if (error) throw error;
  return data ?? [];
}

export async function getProduct(slug: string): Promise<ProductDetail | null> {
  "use cache";
  cacheTag(TAGS.catalogue, `product:${slug}`);
  cacheLife("hours");
  const sb = createPublicClient();
  const { data, error } = await sb
    .from("products")
    .select(`${SUMMARY_SELECT}, description, ingredients, allergens, nutrition, storage_instructions, shelf_life,
      requires_cold_chain, min_order_qty, max_order_qty, content_sections, seo, araf_eligible, subscription_eligible,
      bundle_components(variant_id, quantity, product_variants(name, products!product_variants_product_id_fkey(name))),
      reviews(id, author_name, rating, title, body, created_at, status)`)
    .eq("slug", slug)
    .eq("status", "active")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const raw = data as unknown as RawSummary & {
    bundle_components: { variant_id: string; quantity: number; product_variants: { name: string; products: { name: string } } }[];
    reviews: (ProductDetail["reviews"][number] & { status: string })[];
  };
  const summary = shapeSummary(raw);
  return {
    ...(raw as unknown as ProductDetail),
    ...summary,
    bundle_components: (raw.bundle_components ?? []).map((c) => ({
      variant_id: c.variant_id,
      quantity: c.quantity,
      label: `${c.product_variants.products.name} — ${c.product_variants.name}`,
    })),
    reviews: (raw.reviews ?? []).filter((r) => r.status === "approved"),
  };
}

export async function getCollections() {
  "use cache";
  cacheTag(TAGS.catalogue);
  cacheLife("hours");
  const { data, error } = await createPublicClient()
    .from("collections")
    .select("id, name, slug, description, image_url, accent_color, position, collection_products(product_id, position)")
    .eq("is_active", true)
    .order("position");
  if (error) throw error;
  return data ?? [];
}

export async function getCollectionProducts(slug: string) {
  const collections = await getCollections();
  const c = collections.find((x) => x.slug === slug);
  if (!c) return null;
  const all = await getAllActiveProducts();
  const order = new Map((c.collection_products ?? []).map((cp) => [cp.product_id, cp.position]));
  return {
    collection: c,
    products: all.filter((p) => order.has(p.id)).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)),
  };
}

/** Bestsellers from completed (paid) live sales; falls back to curated featured products for a new business. */
export async function getBestsellers(limit = 4): Promise<{ products: ProductSummary[]; source: "sales" | "featured" }> {
  "use cache";
  cacheTag(TAGS.catalogue, "bestsellers");
  cacheLife("hours");
  const all = await getAllActiveProducts();
  const { data } = await createAdminClient()
    .from("order_items")
    .select("product_id, quantity, orders!inner(payment_status, environment)")
    .in("orders.payment_status", ["paid", "partially_refunded"])
    .eq("orders.environment", "live")
    .limit(5000);
  const units = new Map<string, number>();
  for (const r of (data ?? []) as { product_id: string | null; quantity: number }[]) {
    if (r.product_id) units.set(r.product_id, (units.get(r.product_id) ?? 0) + r.quantity);
  }
  const ranked = all.filter((p) => units.has(p.id)).sort((a, b) => (units.get(b.id) ?? 0) - (units.get(a.id) ?? 0));
  if (ranked.length >= Math.min(limit, 3)) return { products: ranked.slice(0, limit), source: "sales" };
  const featured = all
    .filter((p) => p.is_featured)
    .sort((a, b) => (a.featured_position ?? 999) - (b.featured_position ?? 999));
  return { products: featured.slice(0, limit), source: "featured" };
}

export type PublishedPage = {
  id: string;
  slug: string;
  title: string;
  kind: string;
  excerpt: string | null;
  cover_image_url: string | null;
  published_at: string | null;
  blocks: { id: string; type: string; data: Record<string, unknown> }[];
  seo: { title?: string; description?: string; image?: string };
};

export async function getPublishedPage(slug: string): Promise<PublishedPage | null> {
  "use cache";
  cacheTag(TAGS.content, `page:${slug}`);
  cacheLife("hours");
  const { data, error } = await createPublicClient().from("published_pages").select("*").eq("slug", slug).maybeSingle();
  if (error) throw error;
  return (data as PublishedPage) ?? null;
}

export async function getBlogPosts() {
  "use cache";
  cacheTag(TAGS.content);
  cacheLife("hours");
  const { data, error } = await createPublicClient()
    .from("published_pages")
    .select("slug, title, excerpt, cover_image_url, published_at")
    .eq("kind", "blog")
    .order("published_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function getDeliveryOptions() {
  "use cache";
  cacheTag(TAGS.delivery);
  cacheLife("hours");
  const sb = createPublicClient();
  const [zones, slots, pickups] = await Promise.all([
    sb.from("delivery_zones").select("id, name, state, cities, fee_minor, free_delivery_threshold_minor, min_order_minor, lead_days, same_day_available, same_day_cutoff, supports_cold_chain").eq("is_active", true).order("position"),
    sb.from("delivery_slots").select("id, zone_id, label, start_time, end_time, days_of_week, cutoff_minutes").eq("is_active", true).order("position"),
    sb.from("inventory_locations").select("id, name, address, city, state, pickup_instructions").eq("is_active", true).eq("is_pickup_point", true),
  ]);
  if (zones.error) throw zones.error;
  return { zones: zones.data ?? [], slots: slots.data ?? [], pickups: pickups.data ?? [] };
}

export async function getPaymentMethods() {
  "use cache";
  cacheTag(TAGS.payments);
  cacheLife("hours");
  const { data, error } = await createPublicClient()
    .from("payment_providers")
    .select("id, display_name, description, kind, position, min_order_minor, max_order_minor, environment")
    .eq("is_enabled", true)
    .order("position");
  if (error) throw error;
  return data ?? [];
}

export async function getFlavours() {
  "use cache";
  cacheTag(TAGS.catalogue);
  cacheLife("hours");
  const all = await getAllActiveProducts();
  const map = new Map<string, { value: string; slug: string; swatch_color: string | null; product: ProductSummary }>();
  for (const p of all) {
    for (const a of p.attributes) {
      if (a.attribute_slug === "flavour" && !map.has(a.slug) && p.product_type === "standard") {
        map.set(a.slug, { value: a.value, slug: a.slug, swatch_color: a.swatch_color, product: p });
      }
    }
  }
  return [...map.values()];
}
