import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { signHandoffToken, verifyHandoffToken, HANDOFF_TTL_SECONDS } from "@/lib/araf-handoff";

const SECRET = "unit-test-handoff-secret-at-least-32-chars";
const user = { id: "6f1c1f58-0000-4000-8000-000000000001", email: "ada@example.com" };
const now = 1_800_000_000;

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const forge = (claims: object, secret = SECRET, header: object = { alg: "HS256", typ: "JWT" }) => {
  const data = `${b64(header)}.${b64(claims)}`;
  return `${data}.${createHmac("sha256", secret).update(data).digest("base64url")}`;
};
const base = { iss: "dear-and-daily", aud: "pay-with-araf", sub: user.id, email: user.email, iat: now, exp: now + HANDOFF_TTL_SECONDS, jti: "j1" };

describe("ARAF handoff token", () => {
  it("round-trips the customer's id and email", () => {
    const r = verifyHandoffToken(SECRET, signHandoffToken(SECRET, user, now), now + 5);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.claims).toMatchObject({ sub: user.id, email: user.email, iss: "dear-and-daily", aud: "pay-with-araf" });
  });
  it("carries the customer's name when given, and works without it", () => {
    const named = verifyHandoffToken(SECRET, signHandoffToken(SECRET, { ...user, name: "  Ada Obi " }, now), now);
    expect(named.ok && named.claims.name).toBe("Ada Obi");
    const anon = verifyHandoffToken(SECRET, signHandoffToken(SECRET, { ...user, name: null }, now), now);
    expect(anon.ok && anon.claims.name).toBeUndefined();
  });
  it("gives every token a unique jti (so ARAF can enforce single use)", () => {
    const a = verifyHandoffToken(SECRET, signHandoffToken(SECRET, user, now), now);
    const b = verifyHandoffToken(SECRET, signHandoffToken(SECRET, user, now), now);
    expect(a.ok && b.ok && a.claims.jti !== b.claims.jti).toBe(true);
  });
  it("expires after the TTL (plus a small skew)", () => {
    const t = signHandoffToken(SECRET, user, now);
    expect(verifyHandoffToken(SECRET, t, now + HANDOFF_TTL_SECONDS).ok).toBe(true);
    expect(verifyHandoffToken(SECRET, t, now + HANDOFF_TTL_SECONDS + 60)).toEqual({ ok: false, reason: "expired" });
  });
  it("rejects the wrong secret and tampered payloads", () => {
    expect(verifyHandoffToken("another-secret-another-secret-123456", signHandoffToken(SECRET, user, now), now)).toEqual({ ok: false, reason: "bad signature" });
    const [h, , s] = signHandoffToken(SECRET, user, now).split(".");
    expect(verifyHandoffToken(SECRET, `${h}.${b64({ ...base, email: "attacker@example.com" })}.${s}`, now)).toEqual({ ok: false, reason: "bad signature" });
  });
  it("rejects alg=none and other algorithms", () => {
    expect(verifyHandoffToken(SECRET, `${b64({ alg: "none" })}.${b64(base)}.`, now)).toEqual({ ok: false, reason: "unsupported algorithm" });
    expect(verifyHandoffToken(SECRET, forge(base, SECRET, { alg: "HS512" }), now)).toEqual({ ok: false, reason: "unsupported algorithm" });
  });
  it("rejects a wrong issuer or audience even when correctly signed", () => {
    expect(verifyHandoffToken(SECRET, forge({ ...base, aud: "someone-else" }), now)).toEqual({ ok: false, reason: "wrong issuer or audience" });
    expect(verifyHandoffToken(SECRET, forge({ ...base, iss: "evil" }), now)).toEqual({ ok: false, reason: "wrong issuer or audience" });
  });
  it("rejects over-long lifetimes and garbage input", () => {
    expect(verifyHandoffToken(SECRET, forge({ ...base, exp: now + 3600 }), now)).toEqual({ ok: false, reason: "lifetime too long" });
    expect(verifyHandoffToken(SECRET, "not-a-token", now).ok).toBe(false);
    expect(verifyHandoffToken(SECRET, "a.b.c", now).ok).toBe(false);
  });
});

describe("ARAF handoff is demo-only", () => {
  const set = (appEnv: string) => {
    process.env.APP_ENV = appEnv;
    process.env.ARAF_PORTAL_URL = "https://portal.example.com";
    process.env.ARAF_HANDOFF_SECRET = SECRET;
  };
  const load = async () => {
    const { vi } = await import("vitest");
    vi.resetModules();
    return (await import("@/lib/araf-handoff")).arafHandoffConfig();
  };
  it("is available on the demo", async () => {
    set("demo");
    expect(await load()).toMatchObject({ portalUrl: "https://portal.example.com" });
  });
  it("is always off on production, even when fully configured", async () => {
    set("production");
    expect(await load()).toBeNull();
  });
});
