# Deployment

> Nothing has been deployed by this build. Staging and production need the owner's Vercel, Supabase, payment, Resend and Termii accounts. The steps below are the procedure; follow them and verify each one.

## Environments

| | Development | Staging | Production |
|---|---|---|---|
| Supabase | Local (`supabase start`) | Separate project | Separate project |
| Seed data | `seed.sql` (demo) | Optional demo seed, never real customers | **Never seeded** |
| `PAYMENT_ENVIRONMENT` | `test` | `test` | `live` |
| Payment keys | Test keys or none | Test keys | Live keys |
| `ARAF_MODE` | `simulator` | `simulator` or `disabled` | `disabled` (until live ARAF is built and verified) |
| Vercel | — | Preview deployments of `staging` | Production branch `main` |

Each environment has its own secrets. Never reuse production keys elsewhere, and never point staging at the production database.

### Environment variables

See `.env.example`. Required in every deployed environment:
- `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`;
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
npx supabase link --project-ref <staging-ref>
npx supabase db push            # applies supabase/migrations only — never seed.sql
```

- Apply to staging first, run the e2e suite against staging, then apply to production.
- Migrations are forward-only. Write a new migration to change anything. Never edit an applied one.
- Back up before applying to production (see below).

## Background jobs

`/api/jobs/run` needs `Authorization: Bearer $CRON_SECRET`.
- `vercel.json` schedules it every 10 minutes. **Vercel Hobby only allows daily cron jobs.** On Hobby, use an external scheduler (GitHub Actions schedule, cron-job.org, a Render cron) that calls the URL with the bearer token.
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
2. Staging: migrations applied, e2e passing against staging, a manual test-mode payment for each provider.
3. Production backup taken.
4. Production migrations applied; the app is promoted.
5. `/api/health` returns ok; one live low-value order is paid and refunded.
6. CHANGELOG updated.
