import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signature scheme used by the ARAF SIMULATOR (a proposal, not ARAF's confirmed scheme):
 *   x-araf-signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, `${t}.${rawBody}`)>
 * Events older than the tolerance are rejected (replay protection); event ids are also de-duplicated in the DB.
 */
export const SIGNATURE_TOLERANCE_SECONDS = 300;

export function signPayload(secret: string, rawBody: string, timestamp = Math.floor(Date.now() / 1000)) {
  const v1 = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  return `t=${timestamp},v1=${v1}`;
}

export function verifySignature(secret: string, rawBody: string, header: string | null, now = Math.floor(Date.now() / 1000)) {
  if (!header) return { ok: false as const, reason: "missing signature" };
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2) as [string, string]));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || !parts.v1) return { ok: false as const, reason: "malformed signature" };
  if (Math.abs(now - t) > SIGNATURE_TOLERANCE_SECONDS) return { ok: false as const, reason: "stale timestamp" };
  const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  const a = Buffer.from(parts.v1, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false as const, reason: "bad signature" };
  return { ok: true as const };
}
