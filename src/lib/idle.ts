/**
 * Idle sign-out for the shop: a signed-in customer (or staff member) who does nothing for 30 minutes is signed out.
 * A warning shows one minute before. Activity in any open tab counts, because the last-activity time is shared
 * through localStorage.
 */
const fromEnv = Number(process.env.NEXT_PUBLIC_IDLE_SIGN_OUT_MINUTES);
export const IDLE_SIGN_OUT_MS = (Number.isFinite(fromEnv) && fromEnv >= 0.25 ? fromEnv : 30) * 60_000;
export const IDLE_WARNING_MS = Math.min(60_000, IDLE_SIGN_OUT_MS / 2);
export const IDLE_STORAGE_KEY = "dd-last-activity";

export type IdleState = { kind: "active" } | { kind: "warning"; secondsLeft: number } | { kind: "expired" };

/** Where a signed-in visitor stands, given their last activity time (ms) and the time now. */
export function idleState(lastActivity: number, now: number, timeoutMs = IDLE_SIGN_OUT_MS, warningMs = IDLE_WARNING_MS): IdleState {
  const left = lastActivity + timeoutMs - now;
  if (left <= 0) return { kind: "expired" };
  if (left <= warningMs) return { kind: "warning", secondsLeft: Math.ceil(left / 1000) };
  return { kind: "active" };
}
