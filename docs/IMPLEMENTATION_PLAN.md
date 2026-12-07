# Implementation plan & status

| Phase | Scope | Status |
|---|---|---|
| 1. Foundation | Schema (63 tables), RLS, RBAC (9 roles, permission catalogue), commerce functions, seed, lib layer | Done |
| 2. Storefront | Home (CMS blocks), shop/filters, product pages, bundles, subscriptions page, cart, checkout, order tracking, CMS pages, blog, SEO (metadata, sitemap, robots, JSON-LD) | Done |
| 3. Accounts, delivery, APIs | Auth (register/login/reset/MFA), account portal (orders, addresses, wishlist, subscriptions, support, profile/consents), courier portal, webhooks, jobs, health | Done |
| 4. Admin OS | Dashboard, orders, customers, subscriptions, delivery, products/variants/prices/images/bundles/reviews, categories, collections, inventory batches, media, payments + reconciliation + ARAF, reports + CSV export, marketing/coupons, website CMS, users/roles, integrations, settings, audit log | Done |
| 5. Quality & ops | Unit, DB integration and e2e tests; docs; CI | Done locally. See [TEST_REPORT.md](TEST_REPORT.md) |
| 6. Go-live | Owner tasks below | **Not started**: needs the owner's accounts |

## Go-live checklist (owner)

1. **Supabase.**
   - Create staging and production projects and apply migrations (`supabase db push`).
   - **Do not run `seed.sql` in production.**
   - Enable TOTP MFA and set the SMTP sender.
2. **Vercel.**
   - Create the project and set the env vars per environment (see [DEPLOYMENT.md](DEPLOYMENT.md)).
   - Cron every 10 minutes needs a Pro plan. On Hobby, use an external scheduler calling `/api/jobs/run`.
3. **Paystack and Flutterwave.**
   - Add the live secret keys and the Flutterwave webhook hash.
   - Register the webhook URLs shown in Admin → Integrations.
   - Make a real low-value test purchase and refund it.
4. **Bank transfer.** Enter the real account details in Admin → Settings → Bank transfer.
5. **ARAF.**
   - Obtain API documentation, credentials and a signed agreement.
   - Implement `ArafLiveProvider`.
   - Verify end-to-end in ARAF's sandbox.
   - Keep `ARAF_MODE=disabled` until then.
6. **Messaging.** Set up Resend (verify the sending domain) and Termii (register the sender ID).
7. **Content.**
   - Replace placeholder product images with real photography and tick "genuine photographs".
   - Enter verified nutrition information only.
   - Have legal review the policy pages.
8. **Monitoring.**
   - Add uptime checks on `/api/health`.
   - Error monitoring (e.g. Sentry) is **not yet integrated**.
