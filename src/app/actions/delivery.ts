"use server";

import { z } from "zod";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { assertPermission } from "@/lib/auth";

export type DeliveryState = { ok: boolean; message: string } | null;

const MESSAGES: Record<string, string> = {
  NOT_ASSIGNED: "This delivery isn't assigned to you.",
  ORDER_NOT_PAID: "This order isn't paid — don't hand it over. Contact operations.",
  RECIPIENT_REQUIRED: "Enter the name of the person who received the order.",
  REASON_REQUIRED: "Enter why the delivery failed.",
  INVALID_ACTION: "That step isn't available right now.",
  INVALID_TRANSITION: "That step isn't available for this order's current status.",
};

/** Courier status update. Authorisation (assignment + permission) is enforced inside courier_update_delivery. */
export async function courierUpdateAction(_: DeliveryState, form: FormData): Promise<DeliveryState> {
  const viewer = await assertPermission("delivery.perform");
  const parsed = z
    .object({
      delivery_id: z.string().uuid(),
      action: z.enum(["collected", "out_for_delivery", "delivered", "failed"]),
      recipient_name: z.string().trim().max(120).optional(),
      reason: z.string().trim().max(300).optional(),
      note: z.string().trim().max(300).optional(),
    })
    .safeParse(Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")));
  if (!parsed.success) return { ok: false, message: "Invalid request." };
  const sb = await createClient();
  let proof_path: string | undefined;
  const file = form.get("proof");
  if (file instanceof File && file.size > 0) {
    if (file.size > 8 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) return { ok: false, message: "Photo must be a JPG/PNG/WEBP under 8 MB." };
    proof_path = `${viewer.id}/${parsed.data.delivery_id}-${randomBytes(4).toString("hex")}.${file.type.split("/")[1]}`;
    const up = await sb.storage.from("delivery-proofs").upload(proof_path, file, { contentType: file.type });
    if (up.error) return { ok: false, message: "Photo upload failed. Try again." };
  }
  const { delivery_id, action, ...data } = parsed.data;
  const { error } = await sb.rpc("courier_update_delivery", { p_delivery_id: delivery_id, p_action: action, p_data: { ...data, proof_path } });
  if (error) {
    const key = Object.keys(MESSAGES).find((k) => error.message.includes(k));
    return { ok: false, message: key ? MESSAGES[key] : "Couldn't update. Check your connection and try again." };
  }
  revalidatePath("/delivery");
  return { ok: true, message: action === "delivered" ? "Marked as delivered." : action === "failed" ? "Delivery exception reported." : "Updated." };
}
