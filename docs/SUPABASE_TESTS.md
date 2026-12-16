# Supabase migration and RLS tests

## Current state

- `supabase/config.toml` has **never been in this repository** (not tracked, not ignored, not in history).
- CI (`.github/workflows/ci.yml`) runs `npx supabase start` and then `npm run test:db`. Without `config.toml`, `supabase start` is expected to fail. This has not been confirmed in CI.
- The Supabase CLI could not be run from this environment (the npm-based download failed), so no `config.toml` has been generated or committed.
- The SQL tests below were run on PostgreSQL 16 with a Supabase shim, not on a real Supabase stack.

## Resolving `config.toml` safely (requires a machine with Docker and the CLI)

1. In a clean local clone, run `npx supabase init`. This creates `supabase/config.toml` and `supabase/.gitignore`.
2. Review the generated file. Keep the default local ports. Check that `[db.seed]` points at `./seed.sql` (or the path used by the seed) and that migrations are read from `./migrations`.
3. Run `npx supabase start`, then `npx supabase db reset` to confirm all migrations and the seed apply from scratch.
4. Commit `config.toml` only after steps 2 and 3 pass.

Do not run `supabase link`, `supabase db push` or any command that targets a remote project.

## Tests to run against the local stack

| Test | How | Notes |
|---|---|---|
| Existing DB suite | `npm run test:db` | Creates real GoTrue users and TOTP factors. Needs `.env.local` from `npx supabase status -o env`. |
| ARAF checkout-status SQL | `psql "$LOCAL_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/araf_checkout_statuses.test.sql` | Runs in a rolled-back transaction. Covers constraints, RPCs, idempotency, same-version and stale events, no payment confirmation, anon denial, and customer RLS denial. |

`LOCAL_DB_URL` is the local Postgres URL printed by `supabase status` (default `postgresql://postgres:postgres@127.0.0.1:54322/postgres`).

## Safety guard for any Supabase test run

Refuse to run unless the target host is `127.0.0.1` or `localhost`. Use keys only from `supabase status`, never from Vercel or a `.env` copied from production. The SQL test is rolled back, but the `db reset` that precedes it is destructive, so it must only target the local stack.

## Gaps this does not cover

- Real `auth` schema behaviour and JWT claim shape. The shim approximates `auth.uid()` and `auth.role()` with session settings.
- Storage policies, which the shim only partly represents.
- Extension versions in the hosted project.
- A CI step to run `supabase/tests/*.sql`. It is not yet in `ci.yml`.

## Status

Not run on a real Supabase local stack. Production Supabase has not been touched.
