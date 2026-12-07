"use server";

import { redirect } from "next/navigation";
import { updateTag } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { assertPermission } from "@/lib/auth";
import { slugify } from "@/lib/utils";
import { TAGS } from "@/lib/catalogue";
import type { AdminState } from "./orders";

const BLOCK_TYPES = ["hero", "image_text", "product_collection", "category_grid", "promo_banner", "video", "faq", "newsletter", "testimonials", "rich_text", "brand_story", "cta", "flavour_discovery", "bundle_builder", "subscription", "freshness", "social"] as const;

/** Starting data for each block type, so editors don't start from an empty JSON object. */
const TEMPLATES: Record<string, Record<string, unknown>> = {
  hero: { eyebrow: "", headline: "", headline_accent: "", body: "", image_url: "", image_alt: "", primary_cta: { label: "Shop now", href: "/shop" }, secondary_cta: null, show_price_from: true },
  image_text: { eyebrow: "", title: "", body: "", image_url: "", image_alt: "", image_right: false, cta: null },
  product_collection: { eyebrow: "", title: "", body: "", source: "featured", collection_slug: "", limit: 4 },
  category_grid: { eyebrow: "", title: "Shop by category" },
  promo_banner: { title: "", body: "", cta: { label: "", href: "" }, background: "#43283D" },
  video: { title: "", url: "", poster_url: "" },
  faq: { title: "Questions", items: [{ q: "", a: "" }] },
  newsletter: { title: "Join the list", body: "" },
  testimonials: { title: "What customers say", items: [{ quote: "", name: "", source: "" }] },
  rich_text: { body: "" },
  brand_story: { eyebrow: "", title: "", body: "", image_url: "", cta: null },
  cta: { title: "", cta: { label: "", href: "" } },
  flavour_discovery: { eyebrow: "", title: "", body: "" },
  bundle_builder: { eyebrow: "", title: "", body: "" },
  subscription: { eyebrow: "", title: "", body: "", cta: { label: "Learn more", href: "/subscriptions" } },
  freshness: { title: "", items: [{ title: "", body: "" }] },
  social: { title: "", handle: "" },
};

const s = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
};

function fail(error: { message: string; code?: string } | null, fallback: string): AdminState {
  if (!error) return null;
  if (/FORBIDDEN|permission|42501/i.test(error.message)) return { ok: false, message: "You don't have permission for that." };
  if (error.code === "23505") return { ok: false, message: "That slug is already used by another page." };
  return { ok: false, message: `${fallback} (${error.message.split("\n")[0].slice(0, 120)})` };
}

/** URLs inside block data must be site-relative paths or https links — never javascript:, data: etc. */
function unsafeUrl(value: unknown): string | null {
  if (typeof value === "string") {
    const v = value.trim();
    if (/^(javascript|data|vbscript|file):/i.test(v)) return v.slice(0, 40);
    return null;
  }
  if (Array.isArray(value)) for (const x of value) { const u = unsafeUrl(x); if (u) return u; }
  if (value && typeof value === "object") for (const x of Object.values(value)) { const u = unsafeUrl(x); if (u) return u; }
  return null;
}

export async function createPageAction(_: AdminState, f: FormData): Promise<AdminState> {
  const viewer = await assertPermission("content.write");
  const title = s(f, "title");
  const slug = s(f, "slug") || slugify(title);
  const kind = ["page", "policy", "blog"].includes(s(f, "kind")) ? s(f, "kind") : "page";
  if (title.length < 2) return { ok: false, message: "Title is required." };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return { ok: false, message: "Invalid slug." };
  const reserved = ["shop", "products", "collections", "bundles", "subscriptions", "cart", "checkout", "account", "admin", "delivery", "api", "login", "register", "blog", "track-order", "contact", "corporate", "home"];
  if (kind !== "blog" && reserved.includes(slug)) return { ok: false, message: "That address is used by a built-in page." };
  const sb = await createClient();
  const { data, error } = await sb.from("content_pages").insert({ title, slug, kind, status: "draft", updated_by: viewer.id }).select("id").single();
  if (error) return fail(error, "Couldn't create page");
  await sb.from("content_blocks").insert({ page_id: data.id, position: 0, type: "rich_text", data: { body: "" } });
  redirect(`/admin/website/pages/${data.id}`);
}

export async function savePageMetaAction(pageId: string, _: AdminState, f: FormData): Promise<AdminState> {
  const viewer = await assertPermission("content.write");
  const title = s(f, "title");
  const slug = s(f, "slug");
  if (title.length < 2) return { ok: false, message: "Title is required." };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return { ok: false, message: "Invalid slug." };
  const cover = s(f, "cover_image_url");
  if (cover && !/^(https:\/\/|\/)/.test(cover)) return { ok: false, message: "Cover image must be an https:// link or a site path." };
  const sb = await createClient();
  const { error } = await sb.from("content_pages").update({
    title, slug, excerpt: s(f, "excerpt") || null, cover_image_url: cover || null,
    seo: { title: s(f, "seo_title") || undefined, description: s(f, "seo_description") || undefined },
    updated_by: viewer.id, updated_at: new Date().toISOString(),
  }).eq("id", pageId);
  return fail(error, "Couldn't save") ?? { ok: true, message: "Saved as draft. Publish to update the live site." };
}

export async function saveBlockAction(pageId: string, blockId: string, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("content.write");
  const raw = s(f, "data");
  if (raw.length > 50_000) return { ok: false, message: "Block content is too large." };
  let data: unknown;
  try {
    data = JSON.parse(raw || "{}");
  } catch (e) {
    return { ok: false, message: `The block content isn't valid JSON: ${(e as Error).message.slice(0, 80)}` };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, message: "Block content must be a JSON object { … }." };
  const bad = unsafeUrl(data);
  if (bad) return { ok: false, message: `Unsafe link rejected: ${bad}` };
  const sb = await createClient();
  const { data: block } = await sb.from("content_blocks").select("type").eq("id", blockId).eq("page_id", pageId).single();
  if (!block) return { ok: false, message: "Block not found." };
  const obj = data as Record<string, unknown>;
  if (block.type === "testimonials") {
    // Only genuine, attributable feedback the business holds permission to publish.
    if (f.get("genuine") !== "on") { obj.verified_genuine = false; }
    else obj.verified_genuine = true;
  }
  const position = Number(s(f, "position"));
  const { error } = await sb.from("content_blocks").update({
    data: obj, is_visible: f.get("is_visible") === "on", position: Number.isInteger(position) ? position : 0, updated_at: new Date().toISOString(),
  }).eq("id", blockId);
  return fail(error, "Couldn't save block") ?? { ok: true, message: block.type === "testimonials" && !obj.verified_genuine ? "Saved. Testimonials stay hidden until you confirm they are genuine." : "Block saved (draft)." };
}

export async function addBlockAction(pageId: string, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("content.write");
  const type = s(f, "type");
  if (!(BLOCK_TYPES as readonly string[]).includes(type)) return { ok: false, message: "Choose a block type." };
  const sb = await createClient();
  const { count } = await sb.from("content_blocks").select("id", { count: "exact", head: true }).eq("page_id", pageId);
  const { error } = await sb.from("content_blocks").insert({ page_id: pageId, type, position: (count ?? 0) * 10, data: TEMPLATES[type] ?? {} });
  return fail(error, "Couldn't add block") ?? { ok: true, message: "Block added. Fill it in, then publish." };
}

export async function moveBlockAction(pageId: string, blockId: string, dir: -1 | 1): Promise<AdminState> {
  await assertPermission("content.write");
  const sb = await createClient();
  const { data: blocks } = await sb.from("content_blocks").select("id, position").eq("page_id", pageId).order("position").order("id");
  const list = blocks ?? [];
  const i = list.findIndex((b) => b.id === blockId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return null;
  [list[i], list[j]] = [list[j], list[i]];
  for (const [k, b] of list.entries()) await sb.from("content_blocks").update({ position: k * 10 }).eq("id", b.id);
  return { ok: true, message: "Moved." };
}

export async function deleteBlockAction(blockId: string): Promise<AdminState> {
  await assertPermission("content.write");
  const sb = await createClient();
  const { error } = await sb.from("content_blocks").delete().eq("id", blockId);
  return fail(error, "Couldn't delete block") ?? { ok: true, message: "Block removed (draft)." };
}

export async function publishPageAction(pageId: string): Promise<AdminState> {
  await assertPermission("content.write");
  const sb = await createClient();
  const { data: page } = await sb.from("content_pages").select("slug").eq("id", pageId).single();
  const { data, error } = await sb.rpc("publish_content_page", { p_page_id: pageId });
  if (error) return fail(error, "Couldn't publish");
  updateTag(TAGS.content);
  if (page) updateTag(`page:${page.slug}`);
  return { ok: true, message: `Published version ${data}. The live site is updated.` };
}

export async function unpublishPageAction(pageId: string): Promise<AdminState> {
  await assertPermission("content.write");
  const sb = await createClient();
  const { error } = await sb.from("content_pages").update({ status: "draft" }).eq("id", pageId);
  if (error) return fail(error, "Couldn't unpublish");
  updateTag(TAGS.content);
  return { ok: true, message: "Unpublished — the page is no longer on the site." };
}

export async function restoreVersionAction(pageId: string, version: number): Promise<AdminState> {
  await assertPermission("content.write");
  const sb = await createClient();
  const { data: v } = await sb.from("content_versions").select("blocks").eq("page_id", pageId).eq("version", version).single();
  if (!v) return { ok: false, message: "Version not found." };
  await sb.from("content_blocks").delete().eq("page_id", pageId);
  const rows = (v.blocks as { type: string; data: Record<string, unknown> }[]).map((b, i) => ({ page_id: pageId, type: b.type, data: b.data, position: i * 10 }));
  if (rows.length) {
    const { error } = await sb.from("content_blocks").insert(rows);
    if (error) return fail(error, "Couldn't restore");
  }
  return { ok: true, message: `Draft restored from version ${version}. Publish to make it live.` };
}

export async function deletePageAction(pageId: string): Promise<AdminState> {
  await assertPermission("content.write");
  const sb = await createClient();
  const { data: p } = await sb.from("content_pages").select("kind, status").eq("id", pageId).single();
  if (!p) return { ok: false, message: "Not found." };
  if (p.kind === "home" || p.kind === "policy") return { ok: false, message: "The home page and policy pages can't be deleted." };
  if (p.status === "published") return { ok: false, message: "Unpublish the page first." };
  const { error } = await sb.from("content_pages").delete().eq("id", pageId);
  if (error) return fail(error, "Couldn't delete");
  redirect("/admin/website");
}
