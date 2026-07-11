# ROOMKIT — Local Setup & Deployment (Phase 0)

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
`STORAGE_PROVIDER=local|supabase`, `JOB_RUNNER=inline|worker`.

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
- **Jobs**: `JOB_RUNNER=worker` — run one worker process (`docs to follow in
  M8`) against the same DATABASE_URL.

Never deploy with: `AUTH_PROVIDER=local` exposed to the public internet
(it is a development/e2e backend), `.env` committed, or service-role keys in
client-visible env vars.

## Backups & migrations (to be finalized in M13)

- Nightly `pg_dump` of the production database; retain 14 days.
- Storage bucket versioning or soft-delete window for accidental deletions.
- Migration rollback strategy: forward-fix migrations only; document each
  destructive migration with a restore plan before applying.
