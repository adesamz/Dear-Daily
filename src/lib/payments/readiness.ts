import "server-only";
import { env } from "@/lib/env";
import { arafAvailable, LIVE_ARAF_IMPLEMENTED } from "./araf";

export type Readiness = { id: string; label: string; ready: boolean; missing: string[]; mode: string };

/**
 * Which integrations are configured. Reports only presence/absence of configuration — never values.
 * `bank` is the stored bank-transfer settings (account details are needed before customers can pay by transfer).
 */
export function providerReadiness(bank?: { bank_name?: string | null; account_name?: string | null; account_number?: string | null }): Readiness[] {
  const e = env();
  const has = (v: string | undefined) => Boolean(v && v.trim());
  const keyMode = (k: string | undefined, liveP: string, testP: string) => (!k ? "not configured" : k.startsWith(liveP) ? "live key" : k.startsWith(testP) ? "test key" : "configured");
  const out: Readiness[] = [];

  const paystackMissing = has(e.PAYSTACK_SECRET_KEY) ? [] : ["PAYSTACK_SECRET_KEY"];
  const paystackMode = keyMode(e.PAYSTACK_SECRET_KEY, "sk_live_", "sk_test_");
  if (has(e.PAYSTACK_SECRET_KEY) && ((e.PAYMENT_ENVIRONMENT === "live") !== (paystackMode === "live key"))) paystackMissing.push(`a ${e.PAYMENT_ENVIRONMENT} key matching PAYMENT_ENVIRONMENT`);
  out.push({ id: "paystack", label: "Paystack", ready: paystackMissing.length === 0, missing: paystackMissing, mode: paystackMode });

  const fwMissing = [...(has(e.FLUTTERWAVE_SECRET_KEY) ? [] : ["FLUTTERWAVE_SECRET_KEY"]), ...(has(e.FLUTTERWAVE_WEBHOOK_HASH) ? [] : ["FLUTTERWAVE_WEBHOOK_HASH"])];
  const fwMode = keyMode(e.FLUTTERWAVE_SECRET_KEY, "FLWSECK-", "FLWSECK_TEST-");
  out.push({ id: "flutterwave", label: "Flutterwave", ready: fwMissing.length === 0, missing: fwMissing, mode: e.FLUTTERWAVE_SECRET_KEY?.startsWith("FLWSECK_TEST-") ? "test key" : fwMode });

  const bankMissing = bank ? (["bank_name", "account_name", "account_number"] as const).filter((k) => !bank[k]).map((k) => `bank ${k.replace("_", " ")} (Settings → Payments)`) : [];
  out.push({ id: "bank_transfer", label: "Bank transfer", ready: bankMissing.length === 0, missing: bankMissing, mode: "manual verification" });

  const arafMissing: string[] = [];
  if (e.ARAF_MODE === "disabled") arafMissing.push("ARAF_MODE (sandbox for testing, live only after Bank approval)");
  if (e.ARAF_MODE === "simulator") arafMissing.push("ARAF_MODE=simulator is no longer supported; use sandbox");
  if (e.ARAF_MODE === "live" && !LIVE_ARAF_IMPLEMENTED) arafMissing.push("a live ARAF integration (needs ARAF's official API documentation and credentials)");
  if (e.ARAF_MODE === "sandbox" && e.APP_ENV === "production") arafMissing.push("sandbox is disabled on the production shop");
  out.push({ id: "araf", label: "Pay with ARAF", ready: arafAvailable(), missing: arafMissing, mode: e.ARAF_MODE });

  out.push({ id: "resend", label: "Email (Resend)", ready: has(e.RESEND_API_KEY) && has(e.EMAIL_FROM), missing: [...(has(e.RESEND_API_KEY) ? [] : ["RESEND_API_KEY"]), ...(has(e.EMAIL_FROM) ? [] : ["EMAIL_FROM"])], mode: has(e.RESEND_API_KEY) ? "configured" : "emails are queued but not sent" });
  out.push({ id: "termii", label: "SMS (Termii)", ready: has(e.TERMII_API_KEY) && has(e.TERMII_SENDER_ID), missing: [...(has(e.TERMII_API_KEY) ? [] : ["TERMII_API_KEY"]), ...(has(e.TERMII_SENDER_ID) ? [] : ["TERMII_SENDER_ID"])], mode: has(e.TERMII_API_KEY) ? "configured" : "SMS are queued but not sent" });
  out.push({ id: "cron", label: "Background jobs", ready: has(e.CRON_SECRET), missing: has(e.CRON_SECRET) ? [] : ["CRON_SECRET"], mode: has(e.CRON_SECRET) ? "configured" : "jobs endpoint locked" });
  return out;
}
