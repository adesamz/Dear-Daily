import { readFileSync, existsSync } from "node:fs";

/**
 * Test environment. Loads .env.local (local Supabase URL + keys printed by `supabase start`) and sets
 * TEST-ONLY values for payment secrets. These dummy secrets never reach a real provider: every provider
 * HTTP call in the tests is intercepted by a fetch mock.
 */
if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
Object.assign(process.env, {
  PAYMENT_ENVIRONMENT: "test",
  PAYSTACK_SECRET_KEY: "sk_test_unit_tests_only_not_a_real_key",
  FLUTTERWAVE_SECRET_KEY: "FLWSECK_TEST-unit-tests-only",
  FLUTTERWAVE_WEBHOOK_HASH: "unit-test-webhook-hash",
  ARAF_MODE: "simulator",
  ARAF_WEBHOOK_SECRET: "unit-test-araf-webhook-secret",
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
});
