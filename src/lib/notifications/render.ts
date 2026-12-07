import { formatMoney } from "@/lib/money";

/**
 * Minimal, safe template rendering: only {{variable}} substitution from a whitelisted payload; values are
 * HTML-escaped. No logic, no includes, no script execution — admin-edited templates cannot run code.
 */
export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function templateVars(payload: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (v === null || v === undefined) continue;
    if (k.endsWith("_minor") && typeof v === "number") out[k.replace(/_minor$/, "")] = formatMoney(v);
    out[k] = String(v);
  }
  return out;
}

export function render(template: string, payload: Record<string, unknown>, html = false): string {
  const vars = templateVars(payload);
  return template.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, name: string) => {
    // Own properties only: "{{constructor}}" must not resolve to Object.prototype members.
    const v = Object.hasOwn(vars, name) ? vars[name] : "";
    return html ? escapeHtml(v) : v;
  });
}
