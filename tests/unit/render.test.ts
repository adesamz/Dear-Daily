import { describe, it, expect } from "vitest";
import { render, escapeHtml } from "@/lib/notifications/render";

describe("notification templates", () => {
  it("substitutes variables and formats *_minor amounts as naira", () => {
    expect(render("Order {{order_number}} total {{total}}", { order_number: "CUL-1001", total_minor: 560000 })).toBe("Order CUL-1001 total ₦5,600");
  });
  it("escapes HTML in email bodies so customer input can't inject markup", () => {
    expect(render("<p>Hi {{name}}</p>", { name: '<img src=x onerror="alert(1)">' }, true)).toBe('<p>Hi &lt;img src=x onerror=&quot;alert(1)&quot;&gt;</p>');
  });
  it("leaves unknown variables empty and supports no logic", () => {
    expect(render("{{missing}}|{{ constructor }}|{{#if x}}", {})).toBe("||{{#if x}}");
  });
  it("escapeHtml covers the five significant characters", () => expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;"));
});
