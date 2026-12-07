/** Normalise a Nigerian mobile number to E.164 (+234XXXXXXXXXX). Returns null when invalid. */
export function normaliseNigerianPhone(input: string): string | null {
  let p = input.replace(/[\s()-]/g, "");
  if (p.startsWith("+")) p = p.slice(1);
  if (p.startsWith("234")) p = "0" + p.slice(3);
  if (!/^0[789][01]\d{8}$/.test(p)) return null;
  return "+234" + p.slice(1);
}

export function maskPhone(e164: string): string {
  return e164.length > 7 ? e164.slice(0, 6) + "•••" + e164.slice(-3) : "•••";
}
