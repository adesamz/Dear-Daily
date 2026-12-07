/** Redact sensitive fields before anything is persisted or logged (cards, BVN/NIN, credentials, contact data). */
const SENSITIVE = /(card|pan|cvv|cvc|pin|expiry|exp_month|exp_year|bvn|nin|authorization|auth_code|account_number|accountnumber|bank_account|password|secret|token|signature|bin|last4|email|phone|mobile|customer_code|ip_address|statement|dob|date_of_birth|address)/i;

export function redact<T>(value: T, depth = 0): T {
  if (depth > 8 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1)) as T;
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE.test(k) ? "[redacted]" : redact(v, depth + 1);
    }
    return out as T;
  }
  if (typeof value === "string" && value.length > 2000) return (value.slice(0, 2000) + "…") as T;
  return value;
}
