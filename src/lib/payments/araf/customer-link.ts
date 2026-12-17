import { createHash, createHmac, randomBytes } from "node:crypto";

/**
 * Customer ownership for Pay with ARAF. Pure functions (no environment access) so they can be tested directly.
 *
 * - The customer reference is an opaque HMAC of the signed-in Dear & Daily user id, keyed by a server secret and
 *   bound to the environment. It is not an email address, phone number or account number, and it cannot be
 *   reversed or used across environments.
 * - The link token is 256 bits of randomness. Only its SHA-256 hash is sent to Pay with ARAF. The raw token is
 *   handed to the customer's browser in a URL fragment and is never stored.
 * - Guest orders never use Pay with ARAF. A tracking token is not a substitute for a signed-in identity.
 */

export function arafCustomerReference(userId: string, environment: string, secret: string): string {
  if (!secret) throw new Error("ARAF_CUSTOMER_REF_SECRET is not configured");
  if (!userId) throw new Error("A signed-in customer is required");
  return createHmac("sha256", secret).update(`araf-customer:${environment}:${userId}`).digest("hex");
}

export function linkTokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newLinkToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: linkTokenHash(token) };
}

export { SIGN_IN_FOR_ARAF_MESSAGE, ARAF_NOT_ENABLED_MESSAGE } from "./eligibility";
import { SIGN_IN_FOR_ARAF_MESSAGE, ARAF_NOT_ENABLED_MESSAGE } from "./eligibility";

/**
 * Ownership fields (and their server-side HMAC secret) are only required outside the local simulator, or when the
 * customer-linking contract is explicitly enabled. The simulator must work with no owner and no secret.
 */
export function arafOwnershipRequired(mode: string, linkingEnabled: boolean): boolean {
  return mode !== "simulator" || linkingEnabled;
}

export function arafAccessDecision(input: { signedIn: boolean; provider: string; linkingEnabled: boolean; sandbox: boolean }):
  | { allowed: true }
  | { allowed: false; message: string } {
  if (input.provider !== "araf") return { allowed: true };
  if (!input.signedIn) return { allowed: false, message: SIGN_IN_FOR_ARAF_MESSAGE };
  // In sandbox, ownership can only be enforced once ARAF has confirmed the customer-reference contract.
  if (input.sandbox && !input.linkingEnabled) return { allowed: false, message: ARAF_NOT_ENABLED_MESSAGE };
  return { allowed: true };
}
