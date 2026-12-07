"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { redirect } from "next/navigation";
import { updateTag } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { assertPermission } from "@/lib/auth";
import { parseMajorToMinor } from "@/lib/money";
import { slugify } from "@/lib/utils";
import { TAGS } from "@/lib/catalogue";
import type { AdminState } from "./orders";

const uuid = z.string().uuid();
const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const optStr = (f: FormData, k: string) => str(f, k) || null;
const bool = (f: FormData, k: string) => f.get(k) === "on" || f.get(k) === "true";
const optInt = (f: FormData, k: string) => {
  const s = str(f, k);
  if (!s) return null;
  const n = Number(s);
  return Number.isInteger(n) ? n : NaN;
};
const money = (f: FormData, k: string) => {
  const s = str(f, k);
  return s ? parseMajorToMinor(s) : null;
};

function dbError(error: { message: string; code?: string } | null, fallback: string): AdminState {
  if (!error) return null;
  const m = error.message;
  if (/FORBIDDEN|permission denied|42501|row-level security/i.test(m) || error.code === "42501") return { ok: false, message: "You don't have permission for that." };
  if (error.code === "23505") return { ok: false, message: "That slug, SKU or code is already in use." };
  if (error.code === "23503") return { ok: false, message: "It is still referenced elsewhere (orders, products or batches), so it can't be removed. Archive or deactivate it instead." };
  if (error.code === "23514") return { ok: false, message: `${fallback}: a value is outside the allowed range.` };
  return { ok: false, message: `${fallback} (${m.split("\n")[0].slice(0, 140)})` };
}

const refresh = () => updateTag(TAGS.catalogue);

/* ----------------------------------------------------------------------------------------------- products */

const newProduct = z.object({
  name: z.string().min(2).max(160),
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(120),
  category_id: z.string().uuid().nullable(),
  product_type: z.enum(["standard", "bundle"]),
  short_description: z.string().max(300).nullable(),
  variant_name: z.string().min(1).max(80),
  sku: z.string().regex(/^[A-Za-z0-9._-]{2,40}$/),
  price_minor: z.number().int().min(0),
});

export async function createProductAction(_: AdminState, f: FormData): Promise<AdminState> {
  const viewer = await assertPermission("products.write");
  const parsed = newProduct.safeParse({
    name: str(f, "name"),
    slug: str(f, "slug") || slugify(str(f, "name")),
    category_id: optStr(f, "category_id"),
    product_type: str(f, "product_type") || "standard",
    short_description: optStr(f, "short_description"),
    variant_name: str(f, "variant_name") || "Default",
    sku: str(f, "sku"),
    price_minor: money(f, "price"),
  });
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { ok: false, message: `Check the ${String(field ?? "form").replace("_", " ")} field.` };
  }
  if (!viewer.permissions.has("pricing.write") && parsed.data.price_minor > 0) {
    // Creating a variant sets its first price, which is a pricing decision.
    return { ok: false, message: "Setting a price needs the pricing permission. Leave the price at 0 and ask a pricing manager." };
  }
  const d = parsed.data;
  const sb = await createClient();
  const { data: product, error } = await sb
    .from("products")
    .insert({
      name: d.name, slug: d.slug, category_id: d.category_id, product_type: d.product_type, short_description: d.short_description,
      status: "draft", created_by: viewer.id,
      bundle_config: d.product_type === "bundle" ? { mode: "fixed" } : null,
    })
    .select("id")
    .single();
  if (error) return dbError(error, "Couldn't create product");
  const { error: vErr } = await sb.from("product_variants").insert({ product_id: product.id, name: d.variant_name, sku: d.sku, price_minor: d.price_minor, position: 0 });
  if (vErr) {
    await sb.from("products").delete().eq("id", product.id);
    return dbError(vErr, "Couldn't create the first variant");
  }
  refresh();
  redirect(`/admin/products/${product.id}?created=1`);
}

function parseNutrition(text: string): Record<string, string> | null {
  const rows = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (!rows.length) return null;
  const out: Record<string, string> = {};
  for (const r of rows.slice(0, 30)) {
    const i = r.indexOf(":");
    if (i < 1) continue;
    out[r.slice(0, i).trim().slice(0, 60)] = r.slice(i + 1).trim().slice(0, 60);
  }
  return Object.keys(out).length ? out : null;
}

function parseSections(text: string): { title: string; body: string }[] {
  // "## Title" starts a section; following lines are its markdown body.
  const sections: { title: string; body: string }[] = [];
  for (const line of text.split("\n")) {
    const m = line.match(/^##\s+(.+)$/);
    if (m) sections.push({ title: m[1].trim().slice(0, 80), body: "" });
    else if (sections.length) sections[sections.length - 1].body += line + "\n";
  }
  return sections.map((s) => ({ title: s.title, body: s.body.trim().slice(0, 5000) })).filter((s) => s.title).slice(0, 12);
}

export async function updateProductAction(id: string, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("products.write");
  if (!uuid.safeParse(id).success) return { ok: false, message: "Unknown product." };
  const name = str(f, "name");
  const slug = str(f, "slug");
  if (name.length < 2 || name.length > 160) return { ok: false, message: "Name must be 2–160 characters." };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return { ok: false, message: "Slug may only contain lowercase letters, numbers and hyphens." };
  const minQ = optInt(f, "min_order_qty") ?? 1;
  const maxQ = optInt(f, "max_order_qty");
  if (Number.isNaN(minQ) || Number.isNaN(maxQ) || minQ < 1 || (maxQ !== null && maxQ < minQ)) return { ok: false, message: "Check the order quantity limits." };
  const featuredPos = optInt(f, "featured_position");
  const sb = await createClient();
  const { error } = await sb
    .from("products")
    .update({
      name, slug,
      category_id: optStr(f, "category_id"),
      short_description: optStr(f, "short_description"),
      description: optStr(f, "description"),
      ingredients: optStr(f, "ingredients"),
      allergens: optStr(f, "allergens"),
      nutrition: parseNutrition(str(f, "nutrition")),
      storage_instructions: optStr(f, "storage_instructions"),
      shelf_life: optStr(f, "shelf_life"),
      requires_cold_chain: bool(f, "requires_cold_chain"),
      min_order_qty: minQ,
      max_order_qty: maxQ,
      is_featured: bool(f, "is_featured"),
      featured_position: Number.isNaN(featuredPos) ? null : featuredPos,
      araf_eligible: bool(f, "araf_eligible"),
      subscription_eligible: bool(f, "subscription_eligible"),
      content_sections: parseSections(str(f, "content_sections")),
      tags: str(f, "tags").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 20),
      seo: { title: optStr(f, "seo_title") ?? undefined, description: optStr(f, "seo_description") ?? undefined },
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return dbError(error, "Couldn't save");
  refresh();
  return { ok: true, message: "Product saved." };
}

export async function setProductStatusAction(id: string, status: "draft" | "active" | "archived"): Promise<AdminState> {
  await assertPermission("products.publish");
  const sb = await createClient();
  if (status === "active") {
    const { data: p } = await sb.from("products").select("category_id, product_variants!product_variants_product_id_fkey(id, is_active)").eq("id", id).single();
    if (!p?.category_id) return { ok: false, message: "Choose a category before publishing." };
    if (!(p.product_variants ?? []).some((v: { is_active: boolean }) => v.is_active)) return { ok: false, message: "Add at least one active variant before publishing." };
  }
  const { error } = await sb.from("products").update({ status }).eq("id", id);
  if (error) return dbError(error, "Couldn't change status");
  refresh();
  return { ok: true, message: status === "active" ? "Published — now visible on the storefront." : status === "archived" ? "Archived and hidden from the storefront." : "Moved back to draft and hidden." };
}

export async function deleteDraftProductAction(id: string): Promise<AdminState> {
  await assertPermission("products.publish");
  const sb = await createClient();
  const { error, count } = await sb.from("products").delete({ count: "exact" }).eq("id", id).eq("status", "draft");
  if (error) return dbError(error, "Couldn't delete");
  if (!count) return { ok: false, message: "Only drafts can be deleted. Archive published products instead." };
  refresh();
  redirect("/admin/products");
}

/* ----------------------------------------------------------------------------------------------- variants */

export async function saveVariantAction(productId: string, variantId: string | null, _: AdminState, f: FormData): Promise<AdminState> {
  const viewer = await assertPermission("products.write");
  const canPrice = viewer.permissions.has("pricing.write");
  const name = str(f, "name");
  const sku = str(f, "sku");
  if (!name || name.length > 80) return { ok: false, message: "Variant name is required." };
  if (!/^[A-Za-z0-9._-]{2,40}$/.test(sku)) return { ok: false, message: "SKU: 2–40 letters, numbers, dot, dash or underscore." };
  const row: Record<string, unknown> = {
    name, sku,
    volume_ml: optInt(f, "volume_ml"),
    weight_grams: optInt(f, "weight_grams"),
    position: optInt(f, "position") ?? 0,
    is_active: bool(f, "is_active"),
    track_inventory: bool(f, "track_inventory"),
    updated_at: new Date().toISOString(),
  };
  if ([row.volume_ml, row.weight_grams, row.position].some((n) => Number.isNaN(n))) return { ok: false, message: "Volume, weight and position must be whole numbers." };
  if (canPrice) {
    const price = money(f, "price");
    const compare = money(f, "compare_at");
    const cost = money(f, "cost");
    if (price === null || price < 0) return { ok: false, message: "Enter a valid price in naira." };
    if (compare !== null && compare <= price) return { ok: false, message: "“Compare at” must be higher than the price (or left blank)." };
    Object.assign(row, { price_minor: price, compare_at_price_minor: compare, cost_minor: cost });
  } else if (!variantId) {
    row.price_minor = 0;
  }
  const sb = await createClient();
  const { error } = variantId
    ? await sb.from("product_variants").update(row).eq("id", variantId).eq("product_id", productId)
    : await sb.from("product_variants").insert({ ...row, product_id: productId });
  if (error) return dbError(error, "Couldn't save variant");
  refresh();
  return { ok: true, message: variantId ? "Variant saved." : "Variant added." };
}

export async function deleteVariantAction(variantId: string): Promise<AdminState> {
  await assertPermission("products.write");
  const sb = await createClient();
  const { error } = await sb.from("product_variants").delete().eq("id", variantId);
  if (error) return dbError(error, "Couldn't delete variant");
  refresh();
  return { ok: true, message: "Variant deleted." };
}

export async function schedulePriceAction(variantId: string, _: AdminState, f: FormData): Promise<AdminState> {
  const viewer = await assertPermission("pricing.write");
  const price = money(f, "new_price");
  const compare = money(f, "new_compare_at");
  const when = str(f, "effective_at");
  const at = when ? new Date(`${when}:00+01:00`) : null; // Africa/Lagos (UTC+1, no DST)
  if (price === null || price < 0) return { ok: false, message: "Enter a valid price." };
  if (compare !== null && compare <= price) return { ok: false, message: "“Compare at” must be higher than the new price." };
  if (!at || Number.isNaN(at.getTime()) || at.getTime() < Date.now() + 60_000) return { ok: false, message: "Choose a future date and time (Lagos time)." };
  const sb = await createClient();
  const { data: v } = await sb.from("product_variants").select("price_minor, compare_at_price_minor").eq("id", variantId).single();
  const { error } = await sb.from("product_price_history").insert({
    variant_id: variantId, status: "scheduled", effective_at: at.toISOString(),
    old_price_minor: v?.price_minor ?? null, new_price_minor: price,
    old_compare_at_minor: v?.compare_at_price_minor ?? null, new_compare_at_minor: compare,
    reason: optStr(f, "reason"), changed_by: viewer.id,
  });
  if (error) return dbError(error, "Couldn't schedule");
  return { ok: true, message: "Price change scheduled. It applies automatically at that time." };
}

export async function cancelScheduledPriceAction(historyId: number): Promise<AdminState> {
  await assertPermission("pricing.write");
  const sb = await createClient();
  const { error } = await sb.from("product_price_history").update({ status: "cancelled" }).eq("id", historyId).eq("status", "scheduled");
  return dbError(error, "Couldn't cancel") ?? { ok: true, message: "Scheduled change cancelled." };
}

/* ----------------------------------------------------------------------------------------------- images */

const IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };
const MAX_IMAGE = 8 * 1024 * 1024;

/** Upload an image file to the public media bucket and register it in the library. */
async function uploadMedia(sb: Awaited<ReturnType<typeof createClient>>, file: File, folder: string, alt: string, source: string, userId: string) {
  const ext = IMAGE_TYPES[file.type];
  if (!ext) throw new Error("TYPE");
  if (file.size <= 0 || file.size > MAX_IMAGE) throw new Error("SIZE");
  // Check the file signature rather than trusting the browser-provided type.
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const sig = Array.from(head.slice(0, 4)).map((b) => b.toString(16).padStart(2, "0")).join("");
  const ok =
    (ext === "jpg" && sig.startsWith("ffd8ff")) ||
    (ext === "png" && sig === "89504e47") ||
    (ext === "webp" && sig === "52494646" && String.fromCharCode(...head.slice(8, 12)) === "WEBP") ||
    (ext === "avif" && String.fromCharCode(...head.slice(4, 12)).startsWith("ftypavi"));
  if (!ok) throw new Error("TYPE");
  const path = `${folder}/${randomUUID()}.${ext}`;
  const up = await sb.storage.from("media").upload(path, file, { contentType: file.type, cacheControl: "31536000", upsert: false });
  if (up.error) throw up.error;
  const url = sb.storage.from("media").getPublicUrl(path).data.publicUrl;
  const { data, error } = await sb
    .from("media_assets")
    .insert({ bucket: "media", path, url, mime_type: file.type, size_bytes: file.size, alt, folder, source, is_placeholder: false, uploaded_by: userId })
    .select("id, url")
    .single();
  if (error) {
    await sb.storage.from("media").remove([path]);
    throw error;
  }
  return data;
}

function uploadError(e: unknown): AdminState {
  const m = e instanceof Error ? e.message : String(e);
  if (m === "TYPE") return { ok: false, message: "Use a JPEG, PNG, WebP or AVIF image." };
  if (m === "SIZE") return { ok: false, message: "Images must be under 8 MB." };
  return dbError({ message: m }, "Upload failed");
}

export async function uploadProductImageAction(productId: string, _: AdminState, f: FormData): Promise<AdminState> {
  const viewer = await assertPermission("products.write");
  if (!viewer.permissions.has("media.write")) return { ok: false, message: "Uploading needs the media permission." };
  const files = f.getAll("files").filter((x): x is File => x instanceof File && x.size > 0);
  const alt = str(f, "alt");
  if (!files.length) return { ok: false, message: "Choose at least one image." };
  if (files.length > 8) return { ok: false, message: "Upload up to 8 images at a time." };
  if (alt.length < 3) return { ok: false, message: "Describe the image (alt text) for screen-reader users." };
  const source = str(f, "source") === "business_photo" ? "business_photo" : "upload";
  const sb = await createClient();
  const { data: existing } = await sb.from("product_images").select("id, position, is_featured, is_placeholder").eq("product_id", productId);
  let pos = Math.max(-1, ...(existing ?? []).map((i) => i.position)) + 1;
  const hasRealFeatured = (existing ?? []).some((i) => i.is_featured && !i.is_placeholder);
  try {
    for (const [i, file] of files.entries()) {
      const media = await uploadMedia(sb, file, `products/${productId}`, alt, source, viewer.id);
      const feature = !hasRealFeatured && i === 0;
      if (feature) await sb.from("product_images").update({ is_featured: false }).eq("product_id", productId);
      const { error } = await sb.from("product_images").insert({ product_id: productId, media_id: media.id, url: media.url, alt, position: pos++, is_featured: feature, is_placeholder: false });
      if (error) throw error;
    }
  } catch (e) {
    return uploadError(e);
  }
  refresh();
  return { ok: true, message: files.length === 1 ? "Image uploaded." : `${files.length} images uploaded.` };
}

export async function attachMediaAction(productId: string, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("products.write");
  const mediaId = str(f, "media_id");
  if (!uuid.safeParse(mediaId).success) return { ok: false, message: "Choose an image from the library." };
  const sb = await createClient();
  const { data: m } = await sb.from("media_assets").select("id, url, alt, is_placeholder, mime_type").eq("id", mediaId).is("deleted_at", null).single();
  if (!m || !m.mime_type.startsWith("image/")) return { ok: false, message: "That media item isn't an image." };
  const { count } = await sb.from("product_images").select("id", { count: "exact", head: true }).eq("product_id", productId);
  const { error } = await sb.from("product_images").insert({ product_id: productId, media_id: m.id, url: m.url, alt: str(f, "alt") || m.alt || "", position: count ?? 0, is_placeholder: m.is_placeholder });
  if (error) return dbError(error, "Couldn't attach");
  refresh();
  return { ok: true, message: "Image added from the library." };
}

export async function updateImageAction(imageId: string, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("products.write");
  const alt = str(f, "alt");
  const position = optInt(f, "position");
  if (alt.length < 3) return { ok: false, message: "Alt text is required." };
  if (position === null || Number.isNaN(position)) return { ok: false, message: "Position must be a number." };
  const sb = await createClient();
  const { error } = await sb.from("product_images").update({ alt: alt.slice(0, 200), position }).eq("id", imageId);
  if (error) return dbError(error, "Couldn't save image");
  refresh();
  return { ok: true, message: "Image updated." };
}

export async function featureImageAction(productId: string, imageId: string): Promise<AdminState> {
  await assertPermission("products.write");
  const sb = await createClient();
  await sb.from("product_images").update({ is_featured: false }).eq("product_id", productId);
  const { error } = await sb.from("product_images").update({ is_featured: true }).eq("id", imageId).eq("product_id", productId);
  if (error) return dbError(error, "Couldn't set main image");
  refresh();
  return { ok: true, message: "Main image set." };
}

export async function removeImageAction(imageId: string): Promise<AdminState> {
  await assertPermission("products.write");
  const sb = await createClient();
  // The file stays in the media library (it may be used elsewhere); only the product link is removed.
  const { error } = await sb.from("product_images").delete().eq("id", imageId);
  if (error) return dbError(error, "Couldn't remove image");
  refresh();
  return { ok: true, message: "Image removed from this product." };
}

/* ----------------------------------------------------------------------------------------------- bundles */

export async function saveBundleAction(productId: string, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("products.write");
  const mode = str(f, "mode") === "pick" ? "pick" : "fixed";
  const sb = await createClient();
  if (mode === "pick") {
    const pickCount = optInt(f, "pick_count");
    const eligible = f.getAll("eligible").map(String).filter((v) => uuid.safeParse(v).success);
    if (!pickCount || Number.isNaN(pickCount) || pickCount < 1 || pickCount > 24) return { ok: false, message: "Pick count must be 1–24." };
    if (eligible.length < 1) return { ok: false, message: "Choose the variants customers can pick from." };
    const { error } = await sb.from("products").update({ bundle_config: { mode, pick_count: pickCount, eligible_variant_ids: eligible } }).eq("id", productId);
    if (error) return dbError(error, "Couldn't save bundle");
    await sb.from("bundle_components").delete().eq("bundle_product_id", productId);
  } else {
    const comps: { variant_id: string; quantity: number }[] = [];
    for (const v of f.getAll("component").map(String)) {
      const q = Number(str(f, `qty_${v}`));
      if (uuid.safeParse(v).success && Number.isInteger(q) && q > 0 && q <= 50) comps.push({ variant_id: v, quantity: q });
    }
    if (!comps.length) return { ok: false, message: "A fixed bundle needs at least one component with a quantity." };
    const { error } = await sb.from("products").update({ bundle_config: { mode } }).eq("id", productId);
    if (error) return dbError(error, "Couldn't save bundle");
    await sb.from("bundle_components").delete().eq("bundle_product_id", productId);
    const { error: cErr } = await sb.from("bundle_components").insert(comps.map((c) => ({ ...c, bundle_product_id: productId })));
    if (cErr) return dbError(cErr, "Couldn't save components");
  }
  refresh();
  return { ok: true, message: "Bundle saved. Its stock follows its components." };
}

/* ----------------------------------------------------------------------------------------------- reviews */

export async function moderateReviewAction(reviewId: string, status: "approved" | "rejected"): Promise<AdminState> {
  await assertPermission("products.write");
  const sb = await createClient();
  const { error } = await sb.from("reviews").update({ status }).eq("id", reviewId);
  if (error) return dbError(error, "Couldn't update review");
  refresh();
  return { ok: true, message: status === "approved" ? "Review published." : "Review rejected." };
}

/* ----------------------------------------------------------------------------------------------- categories */

export async function saveCategoryAction(id: string | null, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("categories.write");
  const name = str(f, "name");
  const slug = str(f, "slug") || slugify(name);
  if (name.length < 2) return { ok: false, message: "Name is required." };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return { ok: false, message: "Invalid slug." };
  const accent = str(f, "accent_color");
  if (accent && !/^#[0-9a-fA-F]{6}$/.test(accent)) return { ok: false, message: "Accent colour must be a hex value like #DCE8BE." };
  const parent = optStr(f, "parent_id");
  if (parent && parent === id) return { ok: false, message: "A category can't be its own parent." };
  const row = {
    name, slug, parent_id: parent, description: optStr(f, "description"), accent_color: accent || null,
    position: optInt(f, "position") ?? 0, is_active: bool(f, "is_active"),
    seo: { title: optStr(f, "seo_title") ?? undefined, description: optStr(f, "seo_description") ?? undefined },
  };
  if (Number.isNaN(row.position)) return { ok: false, message: "Position must be a number." };
  const sb = await createClient();
  const { error } = id ? await sb.from("categories").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id) : await sb.from("categories").insert(row);
  if (error) return dbError(error, "Couldn't save category");
  refresh();
  return { ok: true, message: id ? "Category saved." : "Category created." };
}

export async function deleteCategoryAction(id: string): Promise<AdminState> {
  await assertPermission("categories.write");
  const sb = await createClient();
  const { error } = await sb.from("categories").delete().eq("id", id);
  if (error) return dbError(error, "Couldn't delete category");
  refresh();
  return { ok: true, message: "Category deleted." };
}

/* ----------------------------------------------------------------------------------------------- collections */

export async function saveCollectionAction(id: string | null, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("categories.write");
  const name = str(f, "name");
  const slug = str(f, "slug") || slugify(name);
  if (name.length < 2) return { ok: false, message: "Name is required." };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return { ok: false, message: "Invalid slug." };
  const accent = str(f, "accent_color");
  if (accent && !/^#[0-9a-fA-F]{6}$/.test(accent)) return { ok: false, message: "Accent colour must be a hex value." };
  const row = {
    name, slug, description: optStr(f, "description"), accent_color: accent || null,
    position: optInt(f, "position") ?? 0, is_active: bool(f, "is_active"),
    seo: { title: optStr(f, "seo_title") ?? undefined, description: optStr(f, "seo_description") ?? undefined },
  };
  const sb = await createClient();
  const { error } = id ? await sb.from("collections").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id) : await sb.from("collections").insert(row);
  if (error) return dbError(error, "Couldn't save collection");
  refresh();
  return { ok: true, message: id ? "Collection saved." : "Collection created." };
}

export async function deleteCollectionAction(id: string): Promise<AdminState> {
  await assertPermission("categories.write");
  const sb = await createClient();
  const { error } = await sb.from("collections").delete().eq("id", id);
  if (error) return dbError(error, "Couldn't delete collection");
  refresh();
  return { ok: true, message: "Collection deleted." };
}

export async function addToCollectionAction(collectionId: string, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("categories.write");
  const productId = str(f, "product_id");
  if (!uuid.safeParse(productId).success) return { ok: false, message: "Choose a product." };
  const sb = await createClient();
  const { count } = await sb.from("collection_products").select("product_id", { count: "exact", head: true }).eq("collection_id", collectionId);
  const { error } = await sb.from("collection_products").insert({ collection_id: collectionId, product_id: productId, position: count ?? 0 });
  if (error) return dbError(error, "Couldn't add product");
  refresh();
  return { ok: true, message: "Product added." };
}

export async function removeFromCollectionAction(collectionId: string, productId: string): Promise<AdminState> {
  await assertPermission("categories.write");
  const sb = await createClient();
  const { error } = await sb.from("collection_products").delete().eq("collection_id", collectionId).eq("product_id", productId);
  if (error) return dbError(error, "Couldn't remove");
  refresh();
  return { ok: true, message: "Product removed." };
}

/* ----------------------------------------------------------------------------------------------- media library */

export async function uploadMediaAction(_: AdminState, f: FormData): Promise<AdminState> {
  const viewer = await assertPermission("media.write");
  const files = f.getAll("files").filter((x): x is File => x instanceof File && x.size > 0);
  const alt = str(f, "alt");
  const folder = slugify(str(f, "folder") || "general") || "general";
  if (!files.length) return { ok: false, message: "Choose at least one image." };
  if (files.length > 12) return { ok: false, message: "Upload up to 12 at a time." };
  const source = ["business_photo", "canva", "stock", "generated"].includes(str(f, "source")) ? str(f, "source") : "upload";
  const sb = await createClient();
  try {
    for (const file of files) await uploadMedia(sb, file, folder, alt, source, viewer.id);
  } catch (e) {
    return uploadError(e);
  }
  return { ok: true, message: `${files.length} file${files.length === 1 ? "" : "s"} uploaded.` };
}

export async function updateMediaAction(id: string, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("media.write");
  const sb = await createClient();
  const { error } = await sb.from("media_assets").update({ alt: str(f, "alt").slice(0, 200) }).eq("id", id);
  return dbError(error, "Couldn't save") ?? { ok: true, message: "Saved." };
}

export async function deleteMediaAction(id: string): Promise<AdminState> {
  await assertPermission("media.write");
  const sb = await createClient();
  const { count } = await sb.from("product_images").select("id", { count: "exact", head: true }).eq("media_id", id);
  if (count) return { ok: false, message: `Used by ${count} product image${count === 1 ? "" : "s"}. Remove it from those products first.` };
  const { data: m } = await sb.from("media_assets").select("bucket, path").eq("id", id).single();
  const { error } = await sb.from("media_assets").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  if (error) return dbError(error, "Couldn't delete");
  if (m) await sb.storage.from(m.bucket).remove([m.path]);
  return { ok: true, message: "Deleted." };
}
