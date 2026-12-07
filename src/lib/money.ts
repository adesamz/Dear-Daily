/** Money helpers. All amounts are integer minor units (kobo for NGN). Never use floats for money. */

const formatters = new Map<string, Intl.NumberFormat>();

function formatter(currency: string, showKobo: boolean) {
  const key = `${currency}:${showKobo}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: showKobo ? 2 : 0,
      maximumFractionDigits: showKobo ? 2 : 0,
    });
    formatters.set(key, f);
  }
  return f;
}

export function formatMoney(minor: number | bigint | null | undefined, currency = "NGN"): string {
  if (minor === null || minor === undefined) return "—";
  const n = typeof minor === "bigint" ? Number(minor) : minor;
  if (!Number.isSafeInteger(n)) throw new Error("Money amounts must be safe integers in minor units");
  const showKobo = n % 100 !== 0;
  // Division here is for display only.
  return formatter(currency, showKobo).format(n / 100);
}

/** Parse a user-entered major-unit amount ("2,800" or "2800.50") into minor units without float drift. */
export function parseMajorToMinor(input: string): number | null {
  const cleaned = input.replace(/[₦,\s]/g, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.split(".");
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return Number.isSafeInteger(minor) ? minor : null;
}

export function minorToMajorString(minor: number): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return `${sign}${whole}${frac ? "." + String(frac).padStart(2, "0") : ""}`;
}

export function percentOff(priceMinor: number, compareAtMinor: number | null | undefined): number | null {
  if (!compareAtMinor || compareAtMinor <= priceMinor) return null;
  return Math.round(((compareAtMinor - priceMinor) * 100) / compareAtMinor);
}
