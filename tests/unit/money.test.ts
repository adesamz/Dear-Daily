import { describe, it, expect } from "vitest";
import { formatMoney, parseMajorToMinor, minorToMajorString, percentOff } from "@/lib/money";

describe("money (integer kobo)", () => {
  it("formats naira without kobo when whole", () => {
    expect(formatMoney(150000)).toBe("₦1,500");
    expect(formatMoney(280000)).toBe("₦2,800");
    expect(formatMoney(500000)).toBe("₦5,000");
  });
  it("shows kobo when present", () => expect(formatMoney(150050)).toBe("₦1,500.50"));
  it("renders a dash for missing amounts", () => expect(formatMoney(null)).toBe("—"));
  it("rejects non-integer amounts (no floats for money)", () => expect(() => formatMoney(10.5)).toThrow());
  it("parses user input into kobo without float drift", () => {
    expect(parseMajorToMinor("2,800")).toBe(280000);
    expect(parseMajorToMinor("₦ 1500.5")).toBe(150050);
    expect(parseMajorToMinor("0.29")).toBe(29);
    expect(parseMajorToMinor("19.99")).toBe(1999);
  });
  it("rejects malformed amounts", () => {
    for (const bad of ["", "abc", "-5", "1.234", "1e5", "12..3"]) expect(parseMajorToMinor(bad)).toBeNull();
  });
  it("round-trips kobo → string → kobo", () => {
    for (const m of [0, 1, 99, 100, 150000, 280050, 123456789]) expect(parseMajorToMinor(minorToMajorString(m))).toBe(m);
  });
  it("computes percentage off only for genuine reductions", () => {
    expect(percentOff(280000, 350000)).toBe(20);
    expect(percentOff(280000, 280000)).toBeNull();
    expect(percentOff(280000, null)).toBeNull();
  });
});
