# Security

## Secrets

- Secrets live only in environment variables:
  - local: `.env.local`, which is git-ignored;
  - deployed: Vercel/Supabase project settings.
- `.env.example` holds names, never values.
- Server-only modules (`lib/env.ts`, `lib/supabase/admin.ts`, payment adapters) import `server-only`, so they can't be bundled into client code. Only `NEXT_PUBLIC_*` values reach the browser: the site URL, the Supabase URL and the anon key.
- `env()` reports *which* variables are missing or invalid, never their values. Admin → Integrations shows presence and test/live mode only.
- No administrator account or password is seeded. `supabase/seed.sql` is dev-only and keeps `security.require_admin_mfa = true`.
- **Never commit secrets.** If one leaks, rotate it at the provider first, then update the environment.

## Authentication and authorization

- Supabase Auth with email and password. Every staff role except couriers needs TOTP MFA:
  - `has_permission` denies MFA-requiring roles unless the session is `aal2`;
  - `assertPermission` rejects `needsMfa` sessions in server code;
  - `/admin` sends such sessions to `/mfa`.
- Authorization is enforced in three layers:
  1. `proxy.ts`: routing only, not trusted.
  2. Server actions and route handlers: `assertPermission(permission)`.
  3. Postgres: RLS policies, `require_permission()` inside `SECURITY DEFINER` functions, and guard triggers for publish and pricing.
- Function `EXECUTE` is revoked by default and granted function by function. Service-role-only functions (pricing, order placement, payment confirmation) can't be called from the browser.
- Couriers see only deliveries assigned to them (`my_deliveries`, `courier_update_delivery` check the assignment). Customers see only their own orders, addresses and subscriptions. Guests track orders with order number + email/phone + an unguessable token.
- Role grants: `users.manage` is required. Only a super admin can grant or revoke `super_admin`. You can't remove your own roles, and at least one super admin always remains.

## Payments

- See [PAYMENT_INTEGRATIONS.md](PAYMENT_INTEGRATIONS.md).
- Webhook protection:
  - signatures checked in constant time (HMAC-SHA512 for Paystack, the hash for Flutterwave, timestamped HMAC-SHA256 for the ARAF simulator);
  - replay and dedupe through `payment_events`;
  - provider re-verification before confirmation;
  - test and live environments separated.
- An uploaded receipt or screenshot can never mark an order paid. An ARAF approval is not payment.
- No card data, BVN or NIN is collected or stored.

## Data protection

- `lib/redact.ts` strips card, BVN/NIN, credential, contact and address fields from anything logged or stored as a provider payload or audit diff. The audit log UI shows redacted diffs.
- Marketing messages go only to contacts with `marketing_consents.status = 'subscribed'`. Every marketing email carries a one-click unsubscribe link. Transactional messages are separate.
- CSV exports (`reports.export` plus the domain permission, MFA required) neutralise spreadsheet formula injection.

## Web hardening

- **Headers:**
  - CSP: `frame-ancestors 'none'`, `object-src 'none'`, and `form-action` limited to self and the payment providers;
  - HSTS, `nosniff`, `X-Frame-Options: DENY`, Referrer-Policy and Permissions-Policy;
  - the `x-powered-by` header is removed.
- **Uploads:**
  - type is checked by magic bytes (jpg/png/webp/avif), up to 8 MB;
  - files are stored under generated names;
  - bucket MIME allow-lists apply.
  - Delivery proof photos go to a private bucket.
- **CMS:** block JSON is size-limited, and `javascript:`/`data:`/`vbscript:`/`file:` URLs are rejected. Content renders through React, with no `dangerouslySetInnerHTML` for user content.
- **Template rendering** uses own-property lookups only. A prototype-pollution leak was found and fixed by unit tests.
- **Rate limiting:**
  - covers login, registration, password reset, checkout, order tracking and newsletter sign-up;
  - the limiter is **in-memory per instance**. On Vercel, add the platform firewall/WAF rate limits or a shared store (e.g. Upstash) before launch.

## Known gaps and recommendations

- Error monitoring (Sentry or similar) is not integrated. Logs are structured JSON (`lib/logger.ts`) to stdout.
- Rate limiting is not shared across instances (see above).
- CSP allows `'unsafe-inline'` scripts and styles, which Next.js inline bootstrapping requires. Moving to nonces would tighten it.
- Dependency audit: run `npm audit` in CI, and enable Dependabot/Renovate on the repository.
