# Architecture

## Overview

```
Browser ──► Next.js (Vercel)
             ├─ Server Components: read catalogue/CMS (cached, tag-invalidated)
             ├─ Server Actions:    every mutation (cart, checkout, admin, courier)
             ├─ Route handlers:    /api/webhooks/{paystack,flutterwave,araf}, /api/jobs/run,
             │                     /api/health, /api/admin/export
             └─ proxy.ts:          session refresh, auth gating for /account, /admin, /delivery
                    │
                    ▼
            Supabase: Postgres (RLS + SECURITY DEFINER functions), Auth (TOTP MFA), Storage
                    │
                    ▼
            Paystack / Flutterwave APIs · ARAF (simulator) · Resend · Termii
```

## Principles

1. **The database is the source of truth for money and stock.**
   - Pricing (`price_cart`), order creation (`place_order`), payment confirmation (`confirm_payment`), refunds and cancellations are Postgres functions.
   - They run in single transactions with row locks.
   - The client never sends prices. It sends variant IDs, quantities and a coupon code, and the server returns the quote.
2. **Integer kobo everywhere.**
   - Every amount is a `bigint` of minor units (`*_minor`).
   - `lib/money.ts` formats it and parses admin input. Floats never touch money.
3. **Two database clients, used deliberately.**
   - Staff and customer requests use the **user-session client**, so RLS and `has_permission()` apply.
   - The **service-role client** (`lib/supabase/admin.ts`, `server-only`) is used only for:
     - system work: webhooks, jobs, checkout's `place_order`;
     - actions after `assertPermission()` has checked the caller.
4. **Payment is confirmed only by the provider's server-side answer.**
   - None of these mark an order paid on their own: a browser redirect, a webhook body, an uploaded receipt or an ARAF approval.
   - Webhooks are signature-checked and de-duplicated. The provider is then re-queried (`verifyAndApply`) and the amount and currency are compared before `confirm_payment` runs.
5. **Stock is FEFO by batch.**
   - Checkout reserves units against the batches that expire first and are sellable: `released`, not expired, and inside the minimum shelf life.
   - Reservations lock rows (`FOR UPDATE`), so concurrent checkouts can't oversell.
   - Payment converts reservations to sales. Expiry, cancellation and failure release them.
6. **Sandbox and live never mix.**
   - Orders, payments and ARAF sessions carry an `environment` (`test`/`live`) from `PAYMENT_ENVIRONMENT`.
   - Webhooks for the other environment are rejected.

## Request flows

**Checkout:**
1. `/checkout` (client form) calls the `quoteAction` server action, which runs `price_cart` (server prices).
2. On submit it calls `placeOrderAction`. That validates with Zod, then rate-limits.
3. It then calls `place_order`, which is idempotent per key and reserves FEFO stock.
4. Finally it calls `startPayment`, which uses the provider adapter. The result is a redirect URL, bank details, or an ARAF simulator session.

**Payment confirmation:**
1. The provider webhook hits `/api/webhooks/<provider>`.
2. The signature is verified. On failure the handler returns 401.
3. The event is inserted into `payment_events`, which is unique on (provider, event_id). A replay is acknowledged as a duplicate.
4. `verifyAndApply(reference)` re-queries the provider API and compares amount and currency. Depending on the result:
   - match: `confirm_payment`, which moves stock reserved→sold, writes the reconciliation, creates the delivery and queues notifications;
   - mismatch: `amount_mismatch` plus a reconciliation row;
   - failure: `fail_payment`.
5. A job (`reconcile_payments`) re-verifies stale `initiated`/`pending` payments. This covers webhooks that never arrive.

**ARAF:** see [ARAF_INTEGRATION.md](ARAF_INTEGRATION.md). Session states advance through `araf_apply_status` under a transition table. Only a signed `settled` event for the exact amount and currency confirms payment.

**Caching:**
- Catalogue, settings, CMS, delivery and payment-method reads use `"use cache"` with `cacheTag`.
- Admin server actions call `updateTag(...)` after writes, so storefront changes are visible on the next request.

**Background jobs:**
- The scheduler calls `/api/jobs/run` with `Authorization: Bearer $CRON_SECRET`.
- The jobs:
  - reconcile pending payments;
  - expire unpaid orders, which releases stock;
  - expire batches past their date;
  - apply scheduled prices;
  - raise inventory alerts;
  - drain the `background_jobs` queue (notifications).
- Each step is isolated. A failure raises an `alert.job_failed` job.

## Code map

| Path | Purpose |
|---|---|
| `src/app/(store)` | Storefront and account pages |
| `src/app/admin` | Admin pages; `_actions/*` holds the admin server actions |
| `src/app/delivery` | Courier portal |
| `src/app/api` | Webhooks, jobs, health, CSV export |
| `src/lib/payments` | Provider adapters (`paystack.ts`, `flutterwave.ts`, `bank-transfer.ts`, `araf/*`) and `service.ts` orchestration |
| `src/lib/auth.ts` | `getViewer`, `assertPermission` (permission + MFA check) |
| `src/lib/catalogue.ts` | Cached storefront reads and cache `TAGS` |
| `src/lib/jobs/runner.ts` | Maintenance job runner |
| `src/lib/notifications` | Template rendering and dispatch (Resend/Termii; `skipped` without keys) |
| `supabase/migrations` | Schema, functions, RLS, grants, storage |
| `supabase/seed.sql` | **Dev-only** demo data. Never run against production. |
| `tests/unit`, `tests/db`, `tests/e2e` | Vitest unit, Vitest DB integration, Playwright |
