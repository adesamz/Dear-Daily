import "server-only";
import { arafSandboxBaseUrl, arafSandboxKey } from "./sandbox-client";

/** Vendor payments ARAF has made, read from GET /api/v1/settlements (sandbox). Beneficiary accounts are masked by ARAF. */
export type ArafSettlement = {
  payment_reference: string;
  merchant_order_reference: string;
  vendor_reference: string;
  vendor_name: string | null;
  amount: number;
  currency: string;
  status: string;
  reconciliation_status: string;
  confirmed_at: string | null;
  simulated: boolean;
};

export async function listArafSettlements(): Promise<{ ok: true; data: ArafSettlement[] } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${arafSandboxBaseUrl()}/settlements?limit=50`, {
      headers: { Authorization: `Bearer ${arafSandboxKey()}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => ({}))) as { data?: ArafSettlement[]; error?: { code?: string } };
    if (!res.ok) return { ok: false, error: `ARAF returned ${body.error?.code ?? res.status}` };
    return { ok: true, data: body.data ?? [] };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
