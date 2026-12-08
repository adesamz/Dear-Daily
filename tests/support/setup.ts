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
// Unit tests don't touch the database, but env() requires Supabase settings. CI runs them before the local
// stack exists, so fall back to inert placeholders. DB tests run after .env.local is written and use real values.
process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "unit-test-placeholder-anon-key";
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "unit-test-placeholder-service-key";
Object.assign(process.env, {
  PAYMENT_ENVIRONMENT: "test",
  PAYSTACK_SECRET_KEY: "sk_test_unit_tests_only_not_a_real_key",
  FLUTTERWAVE_SECRET_KEY: "FLWSECK_TEST-unit-tests-only",
  FLUTTERWAVE_WEBHOOK_HASH: "unit-test-webhook-hash",
  ARAF_MODE: "simulator",
  ARAF_WEBHOOK_SECRET: "unit-test-araf-webhook-secret",
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
});
