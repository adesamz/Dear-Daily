import type { MetadataRoute } from "next";
import { getAllActiveProducts, getBlogPosts, getCategories, getCollections } from "@/lib/catalogue";
import { siteUrl } from "@/lib/env";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const [products, categories, collections, posts] = await Promise.all([getAllActiveProducts(), getCategories(), getCollections(), getBlogPosts()]);
  const pages = ["", "/shop", "/bundles", "/subscriptions", "/about", "/faq", "/contact", "/corporate", "/blog", "/delivery-policy", "/refund-policy", "/privacy", "/terms", "/track-order"];
  return [
    ...pages.map((p) => ({ url: `${base}${p}`, changeFrequency: "weekly" as const, priority: p === "" ? 1 : 0.6 })),
    ...categories.map((c) => ({ url: `${base}/shop/${c.slug}`, changeFrequency: "weekly" as const, priority: 0.7 })),
    ...collections.map((c) => ({ url: `${base}/collections/${c.slug}`, changeFrequency: "weekly" as const, priority: 0.6 })),
    ...products.map((p) => ({ url: `${base}/products/${p.slug}`, lastModified: p.published_at ?? undefined, changeFrequency: "weekly" as const, priority: 0.8 })),
    ...posts.map((p) => ({ url: `${base}/blog/${p.slug}`, lastModified: p.published_at ?? undefined, priority: 0.5 })),
  ];
}
