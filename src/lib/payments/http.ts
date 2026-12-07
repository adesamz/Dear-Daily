import "server-only";
import { PaymentProviderError } from "./types";

export async function providerFetch<T>(provider: string, url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<{ status: number; body: T }> {
  const { timeoutMs = 15_000, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(url, { ...rest, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  } catch (e) {
    throw new PaymentProviderError(provider, `network error (${(e as Error).name})`);
  }
  let body: T;
  try {
    body = (await res.json()) as T;
  } catch {
    throw new PaymentProviderError(provider, `invalid response (HTTP ${res.status})`, res.status);
  }
  return { status: res.status, body };
}
