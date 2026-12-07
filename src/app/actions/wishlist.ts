"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/auth";

export async function toggleWishlist(productId: string): Promise<{ ok: boolean; saved?: boolean; needLogin?: boolean }> {
  if (!z.string().uuid().safeParse(productId).success) return { ok: false };
  const viewer = await getViewer();
  if (!viewer) return { ok: false, needLogin: true };
  const sb = await createClient();
  const { data: existing } = await sb.from("wishlists").select("product_id").eq("user_id", viewer.id).eq("product_id", productId).maybeSingle();
  if (existing) {
    await sb.from("wishlists").delete().eq("user_id", viewer.id).eq("product_id", productId);
    return { ok: true, saved: false };
  }
  const { error } = await sb.from("wishlists").insert({ user_id: viewer.id, product_id: productId });
  return { ok: !error, saved: !error };
}
