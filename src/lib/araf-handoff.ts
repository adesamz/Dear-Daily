import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

/**
 * Single sign-on handoff from Dear and Daily to the Pay with ARAF customer portal.
 *
 * The customer is already signed in here (Supabase session). We vouch for them to ARAF with a short-lived,
 * HS256-signed JWT instead of sharing or re-collecting their password. ARAF verifies the signature, checks the
 * claims and records `jti` so each token works exactly once.
 *
 *   header : { alg: "HS256", typ: "JWT" }
 *   claims : iss "dear-and-daily" · aud "pay-with-araf" · sub <user id> · email · name (optional) · iat · exp (120 s) · jti
 *
 * The verifier below is the reference implementation to copy into the ARAF portal.
 */
export const HANDOFF_ISSUER = "dear-and-daily";
export const HANDOFF_AUDIENCE = "pay-with-araf";
export const HANDOFF_TTL_SECONDS = 120;
/** Tolerated clock drift between the two deployments. */
export const HANDOFF_CLOCK_SKEW_SECONDS = 10;

export type HandoffClaims = {
  iss: string;
  aud: string;
  sub: string;
  email: string;
  /** Display name for the portal's greeting; optional. */
  name?: string;
  iat: number;
  exp: number;
  jti: string;
};

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const mac = (secret: string, data: string) => createHmac("sha256", secret).update(data).digest();

export function signHandoffToken(secret: string, user: { id: string; email: string; name?: string | null }, now = Math.floor(Date.now() / 1000)) {
  const claims: HandoffClaims = {
    iss: HANDOFF_ISSUER,
    aud: HANDOFF_AUDIENCE,
    sub: user.id,
    email: user.email,
    ...(user.name?.trim() ? { name: user.name.trim().slice(0, 80) } : {}),
    iat: now,
    exp: now + HANDOFF_TTL_SECONDS,
    jti: randomUUID(),
  };
  const data = `${encode({ alg: "HS256", typ: "JWT" })}.${encode(claims)}`;
  return `${data}.${mac(secret, data).toString("base64url")}`;
}

export type HandoffResult = { ok: true; claims: HandoffClaims } | { ok: false; reason: string };

/** Verifies signature, algorithm, issuer, audience and expiry. The caller must still reject a reused `jti`. */
export function verifyHandoffToken(secret: string, token: string, now = Math.floor(Date.now() / 1000)): HandoffResult {
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed token" };
  const [h, p, s] = parts;
  let header: { alg?: string };
  let claims: Partial<HandoffClaims>;
  try {
    header = JSON.parse(Buffer.from(h, "base64url").toString("utf8"));
    claims = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed token" };
  }
  // Pin the algorithm: never trust the header to choose it ("none" / RS-HS confusion attacks).
  if (header.alg !== "HS256") return { ok: false, reason: "unsupported algorithm" };
  const given = Buffer.from(s, "base64url");
  const expected = mac(secret, `${h}.${p}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, reason: "bad signature" };
  if (claims.iss !== HANDOFF_ISSUER || claims.aud !== HANDOFF_AUDIENCE) return { ok: false, reason: "wrong issuer or audience" };
  if (typeof claims.sub !== "string" || typeof claims.email !== "string" || typeof claims.jti !== "string") return { ok: false, reason: "missing claims" };
  if (typeof claims.exp !== "number" || typeof claims.iat !== "number") return { ok: false, reason: "missing claims" };
  if (claims.name !== undefined && typeof claims.name !== "string") return { ok: false, reason: "missing claims" };
  if (now > claims.exp + HANDOFF_CLOCK_SKEW_SECONDS) return { ok: false, reason: "expired" };
  if (claims.iat > now + HANDOFF_CLOCK_SKEW_SECONDS) return { ok: false, reason: "issued in the future" };
  if (claims.exp - claims.iat > HANDOFF_TTL_SECONDS) return { ok: false, reason: "lifetime too long" };
  return { ok: true, claims: claims as HandoffClaims };
}

/**
 * Where to send the customer, or null when the handoff is unavailable.
 * It is a demo-only feature: on the real shop (APP_ENV=production) it is always off, whatever is configured.
 */
export function arafHandoffConfig() {
  const { APP_ENV, ARAF_PORTAL_URL, ARAF_HANDOFF_SECRET } = env();
  if (APP_ENV === "production") return null;
  if (!ARAF_PORTAL_URL || !ARAF_HANDOFF_SECRET) return null;
  return { portalUrl: ARAF_PORTAL_URL.replace(/\/$/, ""), secret: ARAF_HANDOFF_SECRET };
}
