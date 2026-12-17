import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const HANDOFF_TTL_MS = 5 * 60 * 1000;

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function randomCode(): string {
  return randomBytes(32).toString("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}

export function getAllowedCallbacks(): string[] {
  const raw = process.env.DD_ARAF_HANDOFF_ALLOWED_CALLBACKS ?? "";
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

export function isAllowedCallback(uri: string): boolean {
  const allowed = getAllowedCallbacks();
  if (allowed.length === 0) return false;
  let parsed: URL;
  try { parsed = new URL(uri); } catch { return false; }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  return allowed.some((a) => {
    try {
      const p = new URL(a);
      return p.origin === parsed.origin && p.pathname === parsed.pathname;
    } catch { return false; }
  });
}

export function isAllowedReturnTo(value: string | null): string | null {
  if (!value) return null;
  // Allow only same-origin relative paths for D&D return_to values.
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  return value;
}

export function requireServerSecret(provided: string | null): boolean {
  const expected = process.env.DD_ARAF_HANDOFF_SECRET;
  if (!expected || !provided) return false;
  return safeEqual(provided, expected);
}
