# Pay with ARAF: Vercel Preview deployment (sandbox only)

This procedure creates a **Preview** deployment for the Pay with ARAF sandbox. It changes nothing in production: no production environment variables, no production branches (`main`, `demo`), and no production deployments.

## Principles

- Every sandbox value is set at **Preview** scope only. Production scope is not edited.
- Preview uses a sandbox Supabase project, never the production project.
- Preview uses `PAYMENT_ENVIRONMENT=test` and an `sk_test_` ARAF key. Production refuses both (see `src/lib/env.ts`).
- Preview URLs change with each commit, so use a **stable branch alias** for `NEXT_PUBLIC_SITE_URL` and for each approved ARAF return origin.
- Each origin used for `return_url` and `cancel_url` must be added to the ARAF sandbox partner's approved return origins. ARAF rejects others with `RETURN_URL_NOT_APPROVED`.

## Preview-scope variables

| Variable | Preview value | Sensitive |
|---|---|---|
| `APP_ENV` | `development` (the only accepted non-production values are `development`, `demo` and `production`; `demo` is reserved for the demo site) | no |
| `PAYMENT_ENVIRONMENT` | `test` | no |
| `ARAF_MODE` | `sandbox` | no |
| `ARAF_BASE_URL` | the ARAF sandbox API origin (confirm with ARAF; `/api/v1` is appended if missing) | no |
| `ARAF_SECRET_KEY` | `sk_test_…` sandbox key | **yes** |
| `ARAF_WEBHOOK_SECRET` | `whsec_…` from the sandbox endpoint | **yes** |
| `ARAF_VENDOR_REFERENCE` | `self` (after ARAF approves the vendor) | no |
| `NEXT_PUBLIC_SITE_URL` | the stable preview alias for this branch | no |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | the **sandbox** project only | the service role key: **yes** |

Do not add `ARAF_SECRET_KEY` or `ARAF_WEBHOOK_SECRET` at Production scope. Do not set `ARAF_MODE=sandbox` in Production.

## Webhook endpoint

Register `https://<preview-alias>/api/webhooks/araf` as the sandbox endpoint, subscribed to the partner events the sandbox sends. Re-register only if the alias changes.

## Checks before sharing a preview URL

1. Open the deployed `/api/health` and confirm the deployment starts. A value outside `development`, `demo` or `production` for `APP_ENV` fails environment validation (`src/lib/env.ts`).
2. Place a test order and confirm the checkout redirect uses the ARAF sandbox origin, not production.
3. Confirm the return and cancel URLs are on the approved origin.
4. Confirm the status card shows "Not yet confirmed by Dear & Daily" until a verified settlement event (none is sent by the sandbox).

## Not verified

No Preview deployment has been created. Vercel project settings were not inspected from this environment. The steps above are the procedure to follow and verify.
