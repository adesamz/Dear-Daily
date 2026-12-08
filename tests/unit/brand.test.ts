import { describe, it, expect } from "vitest";
import { validatePalette, contrastRatio, brandCssVariables, DEFAULT_BRAND_COLORS } from "@/lib/brand";

describe("brand palette accessibility", () => {
  it("the default Dear and Daily palette passes", () => expect(validatePalette({})).toEqual([]));
  it("plum on cream exceeds 7:1", () => expect(contrastRatio(DEFAULT_BRAND_COLORS.plum, DEFAULT_BRAND_COLORS.cream)).toBeGreaterThan(7));
  it("rejects a low-contrast primary colour", () => expect(validatePalette({ plum: "#C9B9C4" }).length).toBeGreaterThan(0));
  it("rejects invalid hex", () => expect(validatePalette({ berry: "red" })[0]).toMatch(/hex/));
  it("falls back to defaults for an inaccessible palette", () => {
    const vars = brandCssVariables({ plum: "#EEEEEE" }) as Record<string, string>;
    expect(vars["--brand-plum"]).toBe(DEFAULT_BRAND_COLORS.plum);
  });
});
