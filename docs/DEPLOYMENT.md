# ROOMKIT — Local Setup & Deployment

## Local development (no Docker, no paid credentials)

Requirements: Node 20+ (dev machine runs 24), PostgreSQL 14+ (dev machine
uses Postgres.app), npm.

```bash
git clone <repo> roomkit && cd roomkit
npm install
cp .env.example .env          # defaults target local mock mode
# ensure PostgreSQL is running, then:
createdb roomkit_dev
npm run db:migrate            # applies migrations (first created in M1)
npm run db:seed               # 40 seed products
npm run dev
```

Verification commands (all must pass before any milestone is "done"):

```bash
npm run lint
npm run typecheck
npm run test
npm run test:integration      # needs DATABASE_URL to a disposable local DB
npm run test:e2e              # starts the dev server itself
npm run build
```

## Environment

All variables documented in `.env.example`; validated at boot by
`src/lib/env.ts` (fail-fast with readable messages). Local mock mode needs
only `DATABASE_URL` and `AUTH_SECRET`.

Provider switches: `AUTH_PROVIDER=local|supabase`,
`AI_PROVIDER=mock|anthropic`, `IMAGE_PROVIDER=mock|gemini`,
`STORAGE_PROVIDER=local|supabase`, `JOB_RUNNER=inline|worker`,
`ERROR_MONITOR_PROVIDER=console|sentry` (sentry not yet implemented — see
`docs/ERROR_MONITORING.md`).

## Production target (documented, not yet provisioned)

- **Host**: Vercel (Next.js) or any Node host.
- **Database**: managed PostgreSQL (Supabase/Neon/RDS). Run
  `npm run db:deploy` in CI/CD before rollout; never `migrate dev` in prod.
- **Auth**: Supabase project; set `AUTH_PROVIDER=supabase` +
  `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  (+ `SUPABASE_SERVICE_ROLE_KEY` server-side only).
- **Storage**: Supabase Storage **private** bucket `room-images`; the app
  mints short-lived signed URLs server-side after ownership checks.
- **AI**: `AI_PROVIDER=anthropic` + `ANTHROPIC_API_KEY`.
- **Jobs**: `JOB_RUNNER=worker` — run one long-lived worker process
  (`npm run` equivalent of `tsx scripts/worker.ts`, which polls
  `runNextJob()`) against the same `DATABASE_URL`. `scripts/worker.ts` is
  a plain Node process; run it under whatever supervisor the host
  provides (systemd, a Vercel background function, a Fly.io machine,
  etc.) with automatic restart on crash.
- **Error monitoring**: `ERROR_MONITOR_PROVIDER=console` ships to
  structured stdout logs by default — fine if your host aggregates
  container logs. For paged alerting, implement the `sentry` branch
  documented in `docs/ERROR_MONITORING.md`.

Never deploy with: `AUTH_PROVIDER=local` exposed to the public internet
(it is a development/e2e backend), `.env` committed, or service-role keys in
client-visible env vars.

## Rate limiting: single-instance boundary

`src/lib/security/rate-limit.ts` is an in-memory fixed-window limiter,
applied in `src/proxy.ts` (share views, merchant redirects) and in Server
Actions / Route Handlers (sign-in, sign-up, image uploads). This is
correct and effective for a **single Node instance** — which is the
deployment target for the beta.

If you scale to multiple instances behind a load balancer, each instance
gets its own counters, so the *effective* limit multiplies by instance
count and an attacker who lands on different instances per request can
partially evade it. At that point, swap the `Map`-backed store in
`rate-limit.ts` for a shared store (Redis via `INCR`+`EXPIRE`, or a
Postgres table with an atomic `UPDATE ... RETURNING`) behind the same
`rateLimit(key, options)` function signature — every call site is already
written against that interface, so no caller changes.

## Security headers & CSP

Static headers (`X-Content-Type-Options`, `X-Frame-Options`,
`Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`) are
set in `next.config.ts`. The Content-Security-Policy header is set
per-request in `src/proxy.ts` because it needs a fresh nonce every time —
`script-src` is `'self' 'nonce-<random>' 'strict-dynamic'`, which nonces
every framework/page script automatically (Next.js reads the nonce back
out of the CSP header itself). `style-src` intentionally does **not** use
a nonce: this app sets React inline `style={{...}}` props (color swatches,
upload progress bars) on plain DOM nodes, and per the CSP spec, a
nonce/hash present in a directive **disables** `'unsafe-inline'` for that
directive entirely — so `style-src` stays `'self' 'unsafe-inline'`
instead. If you later move all dynamic styling to CSS custom properties
set via a single nonce-tagged `<style>` tag, tighten `style-src` to match
`script-src`.

## Backups & migrations

- Nightly `pg_dump` of the production database; retain 14 days.
  `pg_dump --format=custom $DATABASE_URL > backup-$(date +%F).dump`;
  restore with `pg_restore --clean --if-exists -d $DATABASE_URL <file>`.
- Storage bucket versioning or soft-delete window for accidental
  deletions — note that `deleteProjectDeep`/`deleteAccountDeep`
  (`src/lib/deletion.ts`) remove storage bytes immediately and
  permanently by design (a user-initiated privacy deletion, not an
  accidental one), so bucket versioning protects against operator error,
  not against a user's own deletion request.
- Migrations: `npm run db:deploy` (`prisma migrate deploy`) in CI/CD
  before rollout — forward-fix only, never `migrate dev` against
  production. Every migration in `prisma/migrations/` is a real, applied
  migration (none hand-edited); review the generated SQL before deploying
  a migration that changes a NOT NULL constraint or adds a foreign key to
  a table that may already have orphaned rows (see the
  `feedback_project_cascade` migration for a worked example — it added an
  `onDelete: Cascade` FK, which would fail to apply if any existing
  `Feedback.projectId` referenced a deleted project; check for orphans
  before applying a similar constraint).
- Rollback: no automatic down-migrations. To roll back, write and apply a
  new forward migration that reverses the change, or restore from the
  nightly `pg_dump` for a destructive failure.

## Pre-launch checklist

- [ ] `DATABASE_URL` points at the managed production database, not a dev box.
- [ ] `AUTH_SECRET` is freshly generated for production (never reused from `.env.example` or dev).
- [ ] `AUTH_PROVIDER=supabase`, `STORAGE_PROVIDER=supabase`, `AI_PROVIDER=anthropic`, `JOB_RUNNER=worker`.
- [ ] `NEXT_PUBLIC_APP_URL` matches the real production origin (used in signed-URL and CSP construction).
- [ ] `npm run db:deploy` run against production before first traffic.
- [ ] `npm run db:seed` run once to load the product catalog.
- [ ] `scripts/make-admin.ts` run for at least one real admin account.
- [ ] Worker process (`JOB_RUNNER=worker`) running and supervised.
- [ ] `npm run lint && npm run typecheck && npm run test && npm run test:integration && npm run test:e2e && npm run build` all green on the exact commit being deployed.
