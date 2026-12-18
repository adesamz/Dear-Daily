import type { ArafStatus } from "./types";

/**
 * The five stages Pay with ARAF shows its customers, in the same order and wording, so Dear & Daily tells the
 * customer the same thing. Approved, Rejected and Failed are alternative outcomes.
 */
export type ArafTrackerStage = "SUBMITTED" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | "FAILED";

export const ARAF_TRACKER_STAGES: ReadonlyArray<{ stage: ArafTrackerStage; label: string }> = [
  { stage: "SUBMITTED", label: "Submitted" },
  { stage: "PENDING_APPROVAL", label: "Yet to be approved" },
  { stage: "APPROVED", label: "Approved" },
  { stage: "REJECTED", label: "Rejected" },
  { stage: "FAILED", label: "Failed" },
];

const STAGE: Record<ArafStatus, ArafTrackerStage | null> = {
  initiated: null, // Pay with ARAF has not created the checkout yet
  application_pending: "SUBMITTED", // the order was handed to Pay with ARAF
  application_in_progress: "SUBMITTED",
  submitted: "SUBMITTED",
  under_review: "PENDING_APPROVAL",
  offer_available: "PENDING_APPROVAL",
  offer_accepted: "APPROVED",
  settlement_pending: "APPROVED",
  settled: "APPROVED",
  declined: "REJECTED",
  failed: "FAILED",
  expired: "FAILED",
  cancelled: "FAILED",
  reversed: "FAILED",
};

/** Which tracker stage a Dear & Daily ARAF session status is at (null: nothing to show yet). */
export function arafTrackerStage(status: string | null | undefined): ArafTrackerStage | null {
  if (!status || !(status in STAGE)) return null;
  return STAGE[status as ArafStatus];
}
