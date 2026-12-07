import { describe, it, expect } from "vitest";
import { normaliseNigerianPhone, maskPhone } from "@/lib/phone";

describe("Nigerian phone numbers", () => {
  it.each([
    ["08031234567", "+2348031234567"],
    ["+234 803 123 4567", "+2348031234567"],
    ["2348031234567", "+2348031234567"],
    ["0703-123-4567", "+2347031234567"],
    ["09011234567", "+2349011234567"],
  ])("normalises %s", (input, out) => expect(normaliseNigerianPhone(input)).toBe(out));
  it.each(["0803123456", "06031234567", "+448031234567", "hello", ""])("rejects %s", (input) => expect(normaliseNigerianPhone(input)).toBeNull());
  it("masks for display", () => expect(maskPhone("+2348031234567")).toBe("+23480•••567"));
});
