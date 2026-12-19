import type { ArafStatus } from "./types";

/**
 * The three statuses Pay with ARAF shows its customers, in the same order and wording, so Dear & Daily tells the
 * customer the same thing. "Yet to be approved" counts as Submitted and "Rejected" as Failed.
 * Approved and Failed are alternative outcomes.
 */
export type ArafTrackerStage = "SUBMITTED" | "APPROVED" | "FAILED";

export const ARAF_TRACKER_STAGES: ReadonlyArray<{ stage: ArafTrackerStage; label: string }> = [
  { stage: "SUBMITTED", label: "Submitted" },
  { stage: "APPROVED", label: "Approved" },
  { stage: "FAILED", label: "Failed" },
];

const STAGE: Record<ArafStatus, ArafTrackerStage | null> = {
  initiated: null, // Pay with ARAF has not created the checkout yet
  application_pending: "SUBMITTED", // the order was handed to Pay with ARAF
  application_in_progress: "SUBMITTED",
  submitted: "SUBMITTED",
  under_review: "SUBMITTED", // yet to be approved
  offer_available: "SUBMITTED",
  offer_accepted: "APPROVED",
  settlement_pending: "APPROVED",
  settled: "APPROVED",
  declined: "FAILED", // not approved
  failed: "FAILED",
  expired: "FAILED",
  cancelled: "FAILED",
  reversed: "FAILED",
};

/** Short label for order lists: "Pay with ARAF · Submitted | Approved | Failed" (null: nothing to show yet). */
export function arafListLabel(status: string | null | undefined): { label: string; tone: "warning" | "sage" | "danger" } | null {
  const stage = arafTrackerStage(status);
  if (!stage) return null;
  const name = ARAF_TRACKER_STAGES.find((s) => s.stage === stage)?.label ?? stage;
  return { label: `Pay with ARAF · ${name}`, tone: stage === "SUBMITTED" ? "warning" : stage === "APPROVED" ? "sage" : "danger" };
}

/** An order's Pay with ARAF status: its newest session that Pay with ARAF actually created (past "initiated"). */
export function latestArafStatus(sessions: ReadonlyArray<{ status: string; created_at: string }> | null | undefined): string | null {
  const created = (sessions ?? []).filter((s) => s.status !== "initiated");
  if (!created.length) return null;
  return created.reduce((a, b) => (b.created_at > a.created_at ? b : a)).status;
}

/** Which tracker stage a Dear & Daily ARAF session status is at (null: nothing to show yet). */
export function arafTrackerStage(status: string | null | undefined): ArafTrackerStage | null {
  if (!status || !(status in STAGE)) return null;
  return STAGE[status as ArafStatus];
}
