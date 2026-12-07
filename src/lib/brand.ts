/** Brand colour handling with WCAG contrast validation and safe fallbacks. */
export const DEFAULT_BRAND_COLORS = {
  cream: "#FFF9F1",
  plum: "#43283D",
  blush: "#FBE5E7",
  pistachio: "#DCE8BE",
  berry: "#C65678",
  sage: "#547A59",
  white: "#FFFFFF",
  charcoal: "#292524",
} as const;

export type BrandColorKey = keyof typeof DEFAULT_BRAND_COLORS;
const HEX = /^#[0-9a-fA-F]{6}$/;

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Rules every palette must satisfy (AA: 4.5 for body text, 3 for large text / UI). */
export function validatePalette(colors: Partial<Record<BrandColorKey, string>>) {
  const c = { ...DEFAULT_BRAND_COLORS, ...colors };
  const problems: string[] = [];
  for (const [k, v] of Object.entries(c)) if (!HEX.test(v)) problems.push(`${k} must be a 6-digit hex colour`);
  if (problems.length) return problems;
  if (contrastRatio(c.plum, c.cream) < 7) problems.push("Plum on cream must reach 7:1 contrast (headlines & body text).");
  if (contrastRatio(c.charcoal, c.cream) < 7) problems.push("Charcoal on cream must reach 7:1 contrast.");
  if (contrastRatio("#FFFFFF", c.plum) < 4.5) problems.push("White text on plum buttons must reach 4.5:1.");
  if (contrastRatio(c.berry, c.cream) < 3) problems.push("Berry accent on cream must reach at least 3:1 (large text).");
  if (contrastRatio(c.plum, c.blush) < 4.5) problems.push("Plum on blush must reach 4.5:1.");
  return problems;
}

/** CSS variables for the <html> element. Invalid or inaccessible palettes fall back to defaults. */
export function brandCssVariables(colors?: Partial<Record<BrandColorKey, string>> | null): React.CSSProperties {
  const safe = colors && validatePalette(colors).length === 0 ? { ...DEFAULT_BRAND_COLORS, ...colors } : DEFAULT_BRAND_COLORS;
  return {
    "--brand-cream": safe.cream,
    "--brand-plum": safe.plum,
    "--brand-blush": safe.blush,
    "--brand-pistachio": safe.pistachio,
    "--brand-berry": safe.berry,
    "--brand-sage": safe.sage,
    "--brand-charcoal": safe.charcoal,
  } as React.CSSProperties;
}
