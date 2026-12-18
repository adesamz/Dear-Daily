import { describe, expect, it } from "vitest";
import { ARAF_STATUSES } from "@/lib/payments/araf/types";
import { ARAF_TRACKER_STAGES, arafTrackerStage } from "@/lib/payments/araf/tracker";

describe("Pay with ARAF tracker on Dear & Daily", () => {
  it("uses Pay with ARAF's five stages, in order", () => {
    expect(ARAF_TRACKER_STAGES.map((s) => s.label)).toEqual(["Submitted", "Yet to be approved", "Approved", "Rejected", "Failed"]);
  });

  it("maps every status", () => {
    expect(arafTrackerStage("submitted")).toBe("SUBMITTED");
    expect(arafTrackerStage("application_pending")).toBe("SUBMITTED");
    expect(arafTrackerStage("application_in_progress")).toBe("SUBMITTED");
    expect(arafTrackerStage("under_review")).toBe("PENDING_APPROVAL");
    expect(arafTrackerStage("offer_available")).toBe("PENDING_APPROVAL");
    expect(arafTrackerStage("offer_accepted")).toBe("APPROVED");
    expect(arafTrackerStage("settlement_pending")).toBe("APPROVED");
    expect(arafTrackerStage("settled")).toBe("APPROVED");
    expect(arafTrackerStage("declined")).toBe("REJECTED");
    for (const s of ["failed", "expired", "cancelled", "reversed"]) expect(arafTrackerStage(s)).toBe("FAILED");
    expect(arafTrackerStage("initiated")).toBeNull();
    for (const s of ARAF_STATUSES) expect(() => arafTrackerStage(s)).not.toThrow();
  });

  it("shows nothing for an unknown or missing status", () => {
    expect(arafTrackerStage(null)).toBeNull();
    expect(arafTrackerStage("something_new")).toBeNull();
  });
});
