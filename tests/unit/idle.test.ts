import { describe, expect, it } from "vitest";
import { IDLE_SIGN_OUT_MS, IDLE_WARNING_MS, idleState } from "@/lib/idle";

describe("idle sign-out", () => {
  it("defaults to 30 minutes with a one-minute warning", () => {
    expect(IDLE_SIGN_OUT_MS).toBe(30 * 60_000);
    expect(IDLE_WARNING_MS).toBe(60_000);
  });
  it("is active, then warns, then expires", () => {
    const t0 = 1_000_000;
    expect(idleState(t0, t0 + 28 * 60_000).kind).toBe("active");
    expect(idleState(t0, t0 + 29 * 60_000)).toEqual({ kind: "warning", secondsLeft: 60 });
    expect(idleState(t0, t0 + 29 * 60_000 + 59_500)).toEqual({ kind: "warning", secondsLeft: 1 });
    expect(idleState(t0, t0 + 30 * 60_000).kind).toBe("expired");
    expect(idleState(t0, t0 + 2 * 24 * 3_600_000).kind).toBe("expired");
  });
});
