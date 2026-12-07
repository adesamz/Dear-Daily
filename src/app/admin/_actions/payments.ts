"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { assertPermission } from "@/lib/auth";
import { parseMajorToMinor } from "@/lib/money";
import { verifyAndApply } from "@/lib/payments/service";
import type { AdminState } from "./orders";

/** Staff confirms a bank transfer after seeing the funds in the bank account. Amount must match the order exactly. */
export async function verifyBankTransferAction(paymentId: string, _: AdminState, form: FormData): Promise<AdminState> {
  await assertPermission("payments.verify");
  const amount = parseMajorToMinor(String(form.get("amount") ?? ""));
  const ref = String(form.get("bank_reference") ?? "").trim();
  if (!amount) return { ok: false, message: "Enter the amount received." };
  if (ref.length < 3) return { ok: false, message: "Enter the bank statement reference." };
  if (form.get("confirm") !== "on") return { ok: false, message: "Confirm you have seen the funds in the bank account." };
  const sb = await createClient();
  const { data, error } = await sb.rpc("verify_bank_transfer", { p_payment_id: paymentId, p_amount_minor: amount, p_bank_reference: ref, p_note: String(form.get("note") ?? "") || null });
  revalidatePath("/admin/payments");
  revalidatePath("/admin/orders");
  if (error) return { ok: false, message: /permission|FORBIDDEN/i.test(error.message) ? "You don't have permission." : "Couldn't verify this transfer." };
  const status = (data as { status: string }).status;
  if (status === "amount_mismatch") return { ok: false, message: "Amount doesn't match the order total — not confirmed. Logged for reconciliation." };
  return { ok: true, message: status === "already_confirmed" ? "Already confirmed." : "Payment confirmed. The order is released for fulfilment." };
}

/** Re-check a gateway payment against the provider API (never trusts the browser). */
export async function recheckPaymentAction(reference: string): Promise<AdminState> {
  await assertPermission("payments.verify");
  const outcome = await verifyAndApply(reference, "reconcile");
  revalidatePath("/admin/payments");
  return { ok: outcome === "confirmed" || outcome === "already_confirmed", message: `Provider check: ${outcome.replace(/_/g, " ")}` };
}

export async function rejectBankTransferAction(paymentId: string, _: AdminState, form: FormData): Promise<AdminState> {
  await assertPermission("payments.verify");
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 3) return { ok: false, message: "Give a reason." };
  const sb = await createClient();
  const { data: pay } = await sb.from("payments").select("reference").eq("id", paymentId).single();
  if (!pay) return { ok: false, message: "Payment not found." };
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { error } = await createAdminClient().rpc("fail_payment", { p_reference: pay.reference, p_reason: `Bank transfer not received: ${reason}`, p_status: "failed" });
  revalidatePath("/admin/payments");
  return error ? { ok: false, message: "Couldn't update." } : { ok: true, message: "Marked as not received. The customer can pay again." };
}

export async function resolveReconciliationAction(id: string, _: AdminState, form: FormData): Promise<AdminState> {
  const viewer = await assertPermission("payments.verify");
  const notes = String(form.get("notes") ?? "").trim();
  if (notes.length < 3) return { ok: false, message: "Add resolution notes." };
  const sb = await createClient();
  const { data: row } = await sb.from("payment_reconciliations").select("notes").eq("id", id).single();
  const { error } = await sb
    .from("payment_reconciliations")
    .update({ resolved_at: new Date().toISOString(), resolved_by: viewer.id, notes: `${row?.notes ?? ""}\nResolution: ${notes}`.trim() })
    .eq("id", id);
  revalidatePath("/admin/payments/reconciliation");
  return error ? { ok: false, message: "Couldn't resolve." } : { ok: true, message: "Marked as resolved." };
}
