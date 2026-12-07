import { vi } from "vitest";

/**
 * Intercepts calls to api.paystack.co only (Supabase traffic passes through). Each test decides what
 * "Paystack" answers for a reference, so no request ever reaches the real provider.
 */
export function mockPaystack(answer: (reference: string) => { status: string; amount: number; currency?: string }) {
  const real = globalThis.fetch;
  const calls: string[] = [];
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith("https://api.paystack.co/")) return real(input, init);
    calls.push(url);
    const m = url.match(/\/transaction\/verify\/([^/?]+)/);
    if (m) {
      const reference = decodeURIComponent(m[1]);
      const a = answer(reference);
      return Response.json({ status: true, message: "Verification successful", data: { id: 900000 + calls.length, reference, status: a.status, amount: a.amount, currency: a.currency ?? "NGN", channel: "card" } });
    }
    if (url.endsWith("/refund")) return Response.json({ status: true, message: "Refund queued", data: { id: 77, status: "pending" } });
    return Response.json({ status: false, message: "not mocked" }, { status: 404 });
  });
  return { calls, restore: () => spy.mockRestore() };
}
