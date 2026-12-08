# Deployment

> Nothing has been deployed by this build. The demo and production sites need the owner's Vercel, Supabase, payment, Resend and Termii accounts. The steps below are the procedure; follow them and verify each one.

## Environments

Two hosted sites run from this one repository. They never share a database, keys or customers.

| | Development | Demo (investors/clients) | Production (the real shop) |
|---|---|---|---|
| Git branch | any | `demo` | `main` |
| Vercel project | — | `dear-daily-demo` (production branch `demo`) | `dear-daily` (production branch `main`) |
| Supabase | Local (`supabase start`) | Its own project | Its own project |
| `APP_ENV` | `development` | `demo` | `production` |
| Seed data | `seed.sql` | `seed.sql` (sample catalogue) | **Never seeded** |
| `PAYMENT_ENVIRONMENT` | `test` | `test` (forced by the app) | `live` |
| Payment keys | Test keys or none | Test keys only (live keys are ignored) | Live keys |
| `ARAF_MODE` | `simulator` | `simulator` | `disabled` (until live ARAF is built and verified) |
| Search engines | — | Blocked (robots.txt + `X-Robots-Tag`) | Indexed |
| Banner | — | "Demo site" on every storefront page and in admin | — |

Vercel builds both sites with `NODE_ENV=production`, so `APP_ENV` is what tells them apart. If `APP_ENV` is missing on a hosted site, the app treats it as production (the safe default: simulator off, no demo banner).

Never reuse production keys on the demo, and never point the demo at the production database.

### Release flow

1. Work lands on `main` through pull requests (CI must be green).
2. To refresh the demo: merge `main` into `demo` (or open a PR `main → demo`). Vercel redeploys the demo.
3. Database migrations go to the demo Supabase first, then production (see *Database migrations*).

The demo can also run ahead of `main` to show a feature to an investor before it ships: merge the feature branch into `demo` only.

### First-time setup

Do this once for each site — first the demo, then production.

**1. Supabase project**
1. Create a project (demo: `dear-daily-demo`; production: `dear-daily`). Pick the region closest to Lagos (e.g. `eu-west`).
2. Authentication → Multi-factor: enable **TOTP** (admin requires it).
3. Authentication → URL configuration: set *Site URL* to the site's address and add `https://<site>/**` to the redirect URLs. Do this again whenever the address changes (e.g. adding a custom domain).
4. Apply the schema from your machine:
   ```bash
   npx supabase link --project-ref <project-ref>
   npx supabase db push                 # production: migrations only
   npx supabase db push --include-seed  # demo only: migrations + the sample catalogue in seed.sql
   ```
5. Copy the project URL, anon key and service-role key from Project settings → API.

**2. Vercel project**
1. Add New → Project → import `pmtoje/Dear-Daily`. Name it `dear-daily-demo` or `dear-daily`.
2. Settings → Git → *Production Branch*: `demo` for the demo project, `main` for production.
3. Settings → Environment Variables (Production scope):

   | Variable | Demo | Production |
   |---|---|---|
   | `APP_ENV` | `demo` | `production` |
   | `NEXT_PUBLIC_SITE_URL` | the demo's address, e.g. `https://dear-daily-demo.vercel.app` | the shop's address |
   | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | demo project | production project |
   | `SUPABASE_SERVICE_ROLE_KEY` (mark *Sensitive*) | demo project | production project |
   | `PAYMENT_ENVIRONMENT` | `test` | `live` |
   | `CRON_SECRET` (`openssl rand -hex 24`) | its own value | its own value |
   | `PAYSTACK_SECRET_KEY` | `sk_test_…` | `sk_live_…` |
   | `FLUTTERWAVE_SECRET_KEY`, `FLUTTERWAVE_WEBHOOK_HASH` | `FLWSECK_TEST-…` | live key |
   | `ARAF_MODE`, `ARAF_WEBHOOK_SECRET` | `simulator`, any random value | `disabled` |
   | `RESEND_API_KEY`, `EMAIL_FROM`, `TERMII_*` | optional | as needed |

   Preview deployments (other branches) use the Preview scope; leave it empty or point it at the demo Supabase — never production.
4. Deploy. Check `https://<site>/api/health` returns `{"status":"ok","db":"ok"}`.

**3. Payment dashboards**
- Paystack and Flutterwave each have separate test and live webhook URLs. Set the **test** webhook to the demo site and the **live** webhook to the production site: `https://<site>/api/webhooks/paystack` and `https://<site>/api/webhooks/flutterwave`.

**4. First admin**
Register on the site, confirm the email, then with that site's keys in `.env.local`:
```bash
npm run admin:grant -- you@example.com super_admin
```
For the demo, create a separate admin login to hand to investors. Don't reuse your production login.

**5. Background jobs**
In GitHub → Settings → Secrets and variables → Actions, add `DEMO_SITE_URL`, `DEMO_CRON_SECRET`, `PROD_SITE_URL` and `PROD_CRON_SECRET`. These are the same `CRON_SECRET` values as in Vercel. The *Background jobs* workflow then calls each site every 10 minutes (see below).

### Environment variables

See `.env.example`. Required in every deployed environment:
- `APP_ENV`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`;
- `SUPABASE_SERVICE_ROLE_KEY` (server-only; mark it *Sensitive* in Vercel);
- `PAYMENT_ENVIRONMENT`, `CRON_SECRET` (at least 16 random characters).

Payment, email and SMS keys are optional: without them those features show as "not configured" and can't be enabled.

## CI (GitHub Actions — `.github/workflows/ci.yml`)

Runs on every push and pull request:
1. `npm ci`, then typecheck (`next typegen && tsc`) and lint.
2. Unit tests.
3. Start a local Supabase in the runner, apply all migrations and the dev seed (proves the migrations apply cleanly from scratch), then run the DB integration tests.
4. `next build`.
5. Start the built app and run the Playwright e2e and accessibility suite.

A deploy should require a green CI run (branch protection on `main`).

## Database migrations

```bash
npx supabase link --project-ref <demo-ref>
npx supabase db push            # applies supabase/migrations only — never seed.sql
```

- Apply to the demo first and check it, then link the production project and apply there.
- Migrations are forward-only. Write a new migration to change anything. Never edit an applied one.
- Back up before applying to production (see below).

## Background jobs

`/api/jobs/run` needs `Authorization: Bearer $CRON_SECRET`.
- `.github/workflows/jobs.yml` calls it on both sites every 10 minutes. It skips a site until that site's URL and secret are set as GitHub secrets.
- `vercel.json` adds one daily run per site as a safety net. Vercel Hobby only allows daily cron jobs, and a more frequent one there fails the deploy. On Vercel Pro you can tighten it to `*/10 * * * *`.
- Payment reconciliation and the expiry of unpaid orders depend on this job running.

## Health checks and monitoring

- `GET /api/health` returns `200 {status:"ok", db:"ok"}` or `503`. It reveals no configuration. Point an uptime monitor at it.
- Logs are structured JSON on stdout (Vercel log drains). Failed job steps enqueue `alert.job_failed`, which emails the admin address when Resend is configured.
- Error tracking (Sentry etc.) is not integrated yet.

## Backups

- Supabase Pro has daily backups. Enable Point-in-Time Recovery for production.
- Before each production migration: `npx supabase db dump --linked -f backup-$(date +%F).sql`. Store it in encrypted storage outside the repository.
- Storage buckets (product media, delivery proofs) need their own backup policy.

## Rollback

- **App:** in Vercel, promote the previous production deployment ("Instant Rollback").
- **Database:** migrations are forward-only. Roll back by shipping a corrective migration. For data damage, restore with PITR to a new project, or from the pre-migration dump.
- **Payments:** if a release mis-processes payments, disable the affected provider in Admin → Payments. Checkout hides it immediately. Then reconcile from Admin → Payments → Reconciliation.

## Release checklist

1. CI green on the release commit.
2. Demo: `main` merged into `demo`, migrations applied, a manual test-mode payment for each provider.
3. Production backup taken.
4. Production migrations applied; the app is promoted.
5. `/api/health` returns ok; one live low-value order is paid and refunded.
6. CHANGELOG updated.
