# Test report

**Run date:** 2026-12-07.

**Environment:**
- Local Supabase stack (Docker) with migrations and the dev seed.
- A `next build` production build served by `next start -p 3100`.
- Headless Chromium.

**Payment and ARAF setup:**
- Paystack and Flutterwave were tested with test-only dummy keys, signed webhook fixtures and a mocked provider verify API (`tests/support/paystack-mock.ts`).
- **No real gateway was called**, and no live keys were used.
- ARAF was tested in **simulator** mode only.

Only results that were actually executed are listed.

## Summary

| Suite | Command | Result |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | ✅ no errors |
| Lint | `npx eslint` | ✅ 0 problems |
| Unit | `vitest run tests/unit` | ✅ 38 / 38 passed |
| DB integration | `vitest run tests/db` | ✅ 33 / 33 passed |
| **Vitest total** | `npm test` | ✅ **71 / 71 passed** (10 files) |
| Production build | `npm run build` | ✅ succeeded |
| E2E + accessibility + mobile | `npx playwright test --trace off` | ✅ **21 / 21 passed** (desktop 14, mobile 7) |

## §32 scenario coverage

| # | Scenario | Where | Result |
|---|---|---|---|
| 1 | Browse products | e2e `home shows the hero and products` | ✅ |
| 2 | Select variants | e2e `selecting a size changes the price shown` | ✅ |
| 3 | Add to cart | e2e `adding to cart…` | ✅ |
| 4 | Correct totals | db `checkout: totals/delivery fee`; e2e cart and checkout summary | ✅ |
| 5 | Valid promotion applies | db `checkout: valid coupon` | ✅ |
| 6 | Invalid promotion rejected | db `invalid coupon`; e2e `invalid promo code is rejected` | ✅ |
| 7 | Checkout completes | db `idempotent checkout`; e2e bank transfer checkout | ✅ |
| 8 | Payment verification succeeds | db payments `webhook → verify → confirm` | ✅ |
| 9 | Failed payments stay unpaid | db payments `failed`/`abandoned`, browser-redirect-only | ✅ |
| 10 | Duplicate webhooks don't duplicate | db payments: the same event ×3 is processed once; a different event is a no-op | ✅ |
| 11 | Incorrect amounts rejected | db payments: underpayment and wrong currency give `amount_mismatch` plus reconciliation; bank transfer wrong amount | ✅ |
| 12 | ARAF approval without settlement doesn't release | db araf: application → offer → accept → settlement_pending stays unpaid; a decline stays unpaid | ✅ (simulator) |
| 13 | Verified ARAF settlement updates payment | db araf: a signed settlement for the exact amount marks the order paid. Also: wrong amount → mismatch; skipped steps rejected; forged or stale signature → 401; replay → duplicate | ✅ (simulator) |
| 14 | Admin creates a product | db admin: catalogue manager via RLS; e2e: admin UI create → publish | ✅ |
| 15 | Admin uploads images | db admin: storage upload + media + product_images; anon upload refused | ✅ |
| 16 | Admin changes prices | db admin: price change recorded in history; a role without `pricing.write` is refused | ✅ |
| 17 | Admin creates a category | db admin | ✅ |
| 18 | Published products appear on storefront | db admin (draft hidden, active visible); e2e: admin publish → product page shows it | ✅ |
| 19 | Unauthorized users can't reach admin APIs | db admin: anon, customer and **MFA-less staff** refused (insert, publish rpc, audit log, other orders); a customer can't self-grant roles; e2e: `/admin` redirects and CSV export returns 401/403 | ✅ |
| 20 | Expired products can't be bought | db checkout: expired stock unsellable; FEFO skips quarantine | ✅ |
| 21 | Concurrent checkout can't oversell | db checkout: 12 concurrent orders for 5 units → exactly 5 succeed | ✅ |
| 22 | Cancellation releases stock | db checkout: staff and customer cancellation | ✅ |
| 23 | Refunds recorded | db payments: request → approve → complete; exceeding the paid amount is refused; the marketing role is refused | ✅ |
| 24 | Couriers see only their deliveries | db admin: two couriers, `my_deliveries` isolation, no order reads, can't act on another's delivery | ✅ |
| 25 | CMS changes appear on storefront | db admin: draft private until `publish_content_page`; later drafts don't leak; e2e: admin UI edit → publish → live page | ✅ (see known issue 1) |
| 26 | Mobile checkout has no horizontal overflow | e2e mobile (Pixel 7): `/`, `/shop`, product, `/cart`, `/checkout`, `/track-order` and the checkout form | ✅ |

**Accessibility:** axe (WCAG 2.0/2.1/2.2 A and AA tags) reported no serious or critical violations on `/`, `/shop`, a product page, `/cart`, `/checkout` and `/login`. Automated checks don't replace a manual screen-reader and keyboard audit, which has **not** been done.

## Defects found by testing and fixed

1. **Checkout crashed for every shopper with items in the cart.** A `"use server"` module exported a Zod schema object, which Next.js rejects at runtime. Found by the mobile e2e. Fixed.
2. **Product, category, collection, blog and CMS pages returned HTTP 500 after any catalogue or content change.** Under Partial Prefetching, dynamic-route `params` must be awaited inside `<Suspense>`. Found by e2e after an admin publish. Fixed on all 5 routes; unknown slugs now render the not-found page with `noindex`.
3. **Staff couldn't create products.** The generated search column calls `immutable_tags_text`, which `authenticated` couldn't execute. Found by the DB tests. Fixed by migration `…000800`.
4. **The not-found page inside the store rendered a nested second `<main id="main">`.** This is an accessibility defect. Fixed with a store-level not-found that uses `<section>`.
5. **The dev seed disabled admin MFA, and an aal1 super admin could open `/admin`.** Fixed; `assertPermission` also checks MFA.
6. Template renderer prototype-property leak (unit test). Fixed.
7. Supabase Auth's own rate-limit response was shown as "Incorrect email or password". It now says to wait and retry.
8. Session loading in Server Components read `Date.now()` during prerender, which logged errors. Fixed with `await io()`.

## Known issues (open)

1. **The first request after publishing a never-before-published CMS page can return a stale 404**, if someone requested that URL while it was unpublished. The next request is correct. This was reproduced deterministically; the e2e records it (`[cms] first request after publish: stale 404`) and then asserts the page is live. Adding `revalidatePath` on publish didn't change it. It looks like Next.js on-demand ISR behaviour for unlisted dynamic paths. Pages that were already published, and product publishes, were not affected in testing.
2. The DB tests and e2e **mutate the local database**: test products are archived afterwards, but orders, users and pages remain. Run `supabase db reset` for a clean slate. Never point the tests at staging or production.
3. The app's login rate limit (10 per 15 minutes per IP, in-memory) can block repeated local e2e runs. Restart `next start` to reset it.
4. Not tested:
   - real Paystack, Flutterwave or ARAF calls;
   - email and SMS delivery;
   - Vercel deployment;
   - cron scheduling;
   - backup and restore;
   - load and performance;
   - cross-browser (only Chromium was run);
   - manual screen-reader testing.
