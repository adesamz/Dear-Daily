import "server-only";
import { headers } from "next/headers";

/**
 * Fixed-window, in-memory rate limiter. Effective per server instance; on multi-instance deployments
 * (Vercel) pair it with the platform firewall or a shared store (see SECURITY.md).
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

export async function clientIp() {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const id = `${key}:${await clientIp()}`;
  const now = Date.now();
  const b = buckets.get(id);
  if (!b || b.resetAt < now) {
    buckets.set(id, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 10_000) for (const [k, v] of buckets) if (v.resetAt < now) buckets.delete(k);
    return true;
  }
  b.count += 1;
  return b.count <= limit;
}

export class RateLimitError extends Error {
  constructor() {
    super("Too many requests. Please wait a moment and try again.");
  }
}

export async function enforceRateLimit(key: string, limit: number, windowMs: number) {
  if (!(await rateLimit(key, limit, windowMs))) throw new RateLimitError();
}
