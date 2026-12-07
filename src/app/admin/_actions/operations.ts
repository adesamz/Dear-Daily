"use server";

import { z } from "zod";
import { updateTag } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { assertPermission } from "@/lib/auth";
import { parseMajorToMinor } from "@/lib/money";
import { TAGS } from "@/lib/catalogue";
import type { AdminState } from "./orders";

const uuid = z.string().uuid();
const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const optStr = (f: FormData, k: string) => str(f, k) || null;
const bool = (f: FormData, k: string) => f.get(k) === "on" || f.get(k) === "true";
const int = (f: FormData, k: string, d: number | null = null) => {
  const s = str(f, k);
  if (!s) return d;
  const n = Number(s);
  return Number.isInteger(n) ? n : NaN;
};
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const ERRORS: Record<string, string> = {
  REASON_REQUIRED: "A reason is required.",
  INVALID_QUANTITY: "That quantity isn't possible for this batch.",
  BATCH_NOT_FOUND: "Batch not found.",
  BATCH_ALREADY_EXPIRED: "This batch is already expired and can't be received as sellable stock.",
  NOT_A_COURIER: "That person doesn't have the delivery role.",
};

function fail(error: { message: string; code?: string } | null, fallback: string): AdminState {
  if (!error) return null;
  const m = error.message;
  if (/FORBIDDEN|permission denied|42501|row-level security/i.test(m)) return { ok: false, message: "You don't have permission for that." };
  for (const [k, v] of Object.entries(ERRORS)) if (m.includes(k)) return { ok: false, message: v };
  if (error.code === "23505") return { ok: false, message: "That already exists (duplicate name, code or batch number)." };
  if (error.code === "23514") return { ok: false, message: `${fallback}: a value is outside the allowed range (check dates and quantities).` };
  if (error.code === "23503") return { ok: false, message: "It's still in use elsewhere, so it can't be removed. Deactivate it instead." };
  return { ok: false, message: `${fallback} (${m.split("\n")[0].slice(0, 140)})` };
}

/* ----------------------------------------------------------------------------------------------- inventory */

export async function receiveBatchAction(_: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("inventory.write");
  const variant = str(f, "variant_id");
  const location = str(f, "location_id");
  const batch = str(f, "batch_number");
  const qty = int(f, "quantity");
  const expires = str(f, "expires_on");
  const made = str(f, "manufactured_on");
  if (!uuid.safeParse(variant).success || !uuid.safeParse(location).success) return { ok: false, message: "Choose a variant and a location." };
  if (!/^[A-Za-z0-9._\/-]{2,40}$/.test(batch)) return { ok: false, message: "Batch number: 2–40 letters, numbers or . _ / -" };
  if (!qty || Number.isNaN(qty) || qty < 1 || qty > 100000) return { ok: false, message: "Quantity must be a positive whole number." };
  if (!date.safeParse(expires).success) return { ok: false, message: "Expiry date is required for perishable stock." };
  if (made && !date.safeParse(made).success) return { ok: false, message: "Invalid production date." };
  const costStr = str(f, "unit_cost");
  const cost = costStr ? parseMajorToMinor(costStr) : null;
  if (costStr && cost === null) return { ok: false, message: "Invalid unit cost." };
  const quality = ["released", "quarantine"].includes(str(f, "quality_status")) ? str(f, "quality_status") : "released";
  const sb = await createClient();
  const { error } = await sb.rpc("receive_batch", {
    p_variant_id: variant, p_location_id: location, p_batch_number: batch, p_quantity: qty,
    p_expires_on: expires, p_manufactured_on: made || null, p_unit_cost_minor: cost,
    p_supplier: optStr(f, "supplier"), p_quality_status: quality, p_notes: optStr(f, "notes"), p_storage: optStr(f, "storage"),
  });
  if (error) return fail(error, "Couldn't receive batch");
  updateTag(TAGS.catalogue);
  return { ok: true, message: `Received ${qty} units into batch ${batch}.` };
}

export async function adjustBatchAction(batchId: string, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("inventory.write");
  const kind = str(f, "kind");
  const qty = int(f, "quantity");
  const reason = str(f, "reason");
  if (!["damage", "expire", "adjust"].includes(kind)) return { ok: false, message: "Choose an adjustment type." };
  if (qty === null || Number.isNaN(qty) || qty === 0) return { ok: false, message: "Enter a quantity (negative to reduce for counts)." };
  if (reason.length < 3) return { ok: false, message: "Give a reason — it goes into the stock ledger." };
  const sb = await createClient();
  const { error } = await sb.rpc("adjust_batch", { p_batch_id: batchId, p_kind: kind, p_quantity: qty, p_reason: reason });
  if (error) return fail(error, "Couldn't adjust");
  updateTag(TAGS.catalogue);
  return { ok: true, message: "Stock adjusted and recorded." };
}

export async function setBatchQualityAction(batchId: string, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("inventory.write");
  const status = str(f, "status");
  const reason = str(f, "reason");
  if (!["released", "quarantine", "rejected"].includes(status)) return { ok: false, message: "Choose a quality status." };
  if (reason.length < 3) return { ok: false, message: "Give a reason." };
  const sb = await createClient();
  const { error } = await sb.rpc("set_batch_quality", { p_batch_id: batchId, p_status: status, p_reason: reason });
  if (error) return fail(error, "Couldn't change quality status");
  updateTag(TAGS.catalogue);
  return { ok: true, message: status === "released" ? "Batch released for sale." : "Batch held — it can't be sold." };
}

export async function saveLocationAction(id: string | null, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("inventory.write");
  const name = str(f, "name");
  const code = str(f, "code").toUpperCase();
  if (name.length < 2 || !/^[A-Z0-9-]{2,12}$/.test(code)) return { ok: false, message: "Name and a 2–12 character code are required." };
  const row = {
    name, code, address: optStr(f, "address"), city: optStr(f, "city"), state: optStr(f, "state"),
    is_active: bool(f, "is_active"), is_pickup_point: bool(f, "is_pickup_point"), has_cold_storage: bool(f, "has_cold_storage"),
    pickup_instructions: optStr(f, "pickup_instructions"),
  };
  const sb = await createClient();
  const { error } = id ? await sb.from("inventory_locations").update(row).eq("id", id) : await sb.from("inventory_locations").insert(row);
  if (error) return fail(error, "Couldn't save location");
  updateTag(TAGS.delivery);
  return { ok: true, message: "Location saved." };
}

export async function updateBatchNotesAction(batchId: string, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("inventory.write");
  const sb = await createClient();
  const { error } = await sb.from("inventory_batches").update({ supplier: optStr(f, "supplier"), storage_requirements: optStr(f, "storage"), notes: optStr(f, "notes") }).eq("id", batchId);
  return fail(error, "Couldn't save") ?? { ok: true, message: "Batch details saved." };
}

/* ----------------------------------------------------------------------------------------------- delivery */

function minor(f: FormData, k: string) {
  const s = str(f, k);
  return s ? parseMajorToMinor(s) : null;
}

export async function saveZoneAction(id: string | null, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("delivery.manage");
  const name = str(f, "name");
  const fee = minor(f, "fee");
  if (name.length < 2) return { ok: false, message: "Zone name is required." };
  if (fee === null || fee < 0) return { ok: false, message: "Enter the delivery fee in naira (0 for free)." };
  const cutoff = str(f, "same_day_cutoff");
  const row = {
    name, state: str(f, "state") || "Lagos",
    cities: str(f, "cities").split(",").map((c) => c.trim()).filter(Boolean).slice(0, 100),
    fee_minor: fee,
    free_delivery_threshold_minor: minor(f, "free_threshold"),
    min_order_minor: minor(f, "min_order") ?? 0,
    lead_days: int(f, "lead_days", 1),
    same_day_available: bool(f, "same_day_available"),
    same_day_cutoff: /^\d{2}:\d{2}$/.test(cutoff) ? cutoff : null,
    supports_cold_chain: bool(f, "supports_cold_chain"),
    daily_capacity: int(f, "daily_capacity"),
    is_active: bool(f, "is_active"),
    position: int(f, "position", 0),
    notes: optStr(f, "notes"),
  };
  if ([row.lead_days, row.daily_capacity, row.position].some((n) => Number.isNaN(n))) return { ok: false, message: "Lead days, capacity and order must be whole numbers." };
  const sb = await createClient();
  const { error } = id ? await sb.from("delivery_zones").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id) : await sb.from("delivery_zones").insert(row);
  if (error) return fail(error, "Couldn't save zone");
  updateTag(TAGS.delivery);
  return { ok: true, message: "Zone saved. New checkouts use these fees immediately." };
}

export async function saveSlotAction(zoneId: string, id: string | null, _: AdminState, f: FormData): Promise<AdminState> {
  await assertPermission("delivery.manage");
  const start = str(f, "start_time");
  const end = str(f, "end_time");
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) || end <= start) return { ok: false, message: "End time must be after start time." };
  const days = f.getAll("days").map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (!days.length) return { ok: false, message: "Choose at least one day." };
  const row = {
    zone_id: zoneId, label: str(f, "label") || `${start}–${end}`, start_time: start, end_time: end, days_of_week: days,
    capacity: int(f, "capacity"), cutoff_minutes: int(f, "cutoff_minutes", 120), is_active: bool(f, "is_active"), position: int(f, "position", 0),
  };
  if ([row.capacity, row.cutoff_minutes, row.position].some((n) => Number.isNaN(n))) return { ok: false, message: "Capacity and cut-off must be whole numbers." };
  const sb = await createClient();
  const { error } = id ? await sb.from("delivery_slots").update(row).eq("id", id) : await sb.from("delivery_slots").insert(row);
  if (error) return fail(error, "Couldn't save slot");
  updateTag(TAGS.delivery);
  return { ok: true, message: "Slot saved." };
}

/* ----------------------------------------------------------------------------------------------- subscriptions */

export async function staffSubscriptionAction(subscriptionId: string, op: "pause" | "resume" | "cancel" | "skip"): Promise<AdminState> {
  await assertPermission("subscriptions.manage");
  const sb = await createClient();
  const { data: s } = await sb.from("subscriptions").select("status, next_delivery_date, interval_days").eq("id", subscriptionId).single();
  if (!s) return { ok: false, message: "Subscription not found." };
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (op === "pause") Object.assign(patch, { status: "paused" });
  if (op === "resume") Object.assign(patch, { status: "active", paused_until: null });
  if (op === "cancel") Object.assign(patch, { status: "cancelled", cancelled_at: new Date().toISOString() });
  if (op === "skip" && s.next_delivery_date) {
    const d = new Date(`${s.next_delivery_date}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + (s.interval_days ?? 7));
    patch.next_delivery_date = d.toISOString().slice(0, 10);
  }
  const { error } = await sb.from("subscriptions").update(patch).eq("id", subscriptionId);
  return fail(error, "Couldn't update subscription") ?? { ok: true, message: "Subscription updated." };
}

/* ----------------------------------------------------------------------------------------------- support & corporate */

export async function updateSupportAction(id: string, status: "open" | "in_progress" | "resolved" | "closed"): Promise<AdminState> {
  const viewer = await assertPermission("support.manage");
  const sb = await createClient();
  const { error } = await sb.from("support_requests").update({ status, assigned_to: viewer.id, updated_at: new Date().toISOString() }).eq("id", id);
  return fail(error, "Couldn't update") ?? { ok: true, message: "Request updated." };
}

export async function reviewCorporateAction(id: string, status: "approved" | "rejected"): Promise<AdminState> {
  const viewer = await assertPermission("corporate.manage");
  const sb = await createClient();
  const { error } = await sb.from("corporate_accounts").update({ status, reviewed_by: viewer.id, reviewed_at: new Date().toISOString() }).eq("id", id);
  return fail(error, "Couldn't update") ?? { ok: true, message: `Corporate account ${status}.` };
}
