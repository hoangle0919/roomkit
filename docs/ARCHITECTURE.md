# ROOMKIT — Architecture Decisions

## Shape

A **modular monolith** on Next.js App Router. No microservices for the
private beta. Business logic lives in `src/lib/**` as pure modules;
UI (app router pages/components) stays thin and calls server actions that
validate with Zod and enforce authorization independently.

```
src/
  app/                    # Next.js App Router (UI + server actions)
  lib/
    domain/enums.ts       # canonical vocabularies (mirror Prisma enums)
    schemas/              # Zod boundary contracts (intake, products, AI output)
    recommendation/       # deterministic engine: eligibility, scoring, bundles
    projects/status.ts    # status state machine
    ai/provider.ts        # text-model provider interface
    images/provider.ts    # visualization provider interface
    catalog/              # seed products
    env.ts                # environment validation (fail fast)
    db.ts                 # PrismaClient singleton (pg driver adapter)
prisma/                   # schema, migrations, seed
tests/unit | integration | e2e
```

## Stack

Next.js 16 (App Router), React 19, strict TypeScript, Tailwind CSS 4,
PostgreSQL, Prisma 7 (pg driver adapter, `prisma-client` generator with
output in `src/generated/prisma`, real migrations), Zod 4, React Hook Form,
Vitest, Playwright.

## Provider abstractions

Every external capability sits behind an interface with a **fully functioning
local/mock implementation**, selected by env (`src/lib/env.ts`):

| Capability     | Env switch              | Local default | Production adapter        |
| -------------- | ------------------------ | ------------- | ------------------------- |
| Auth           | `AUTH_PROVIDER`          | `local`       | Supabase Auth             |
| Text model     | `AI_PROVIDER`            | `mock`        | Anthropic Claude          |
| Visualization  | `IMAGE_PROVIDER`         | `mock`        | not implemented — see `docs/AI_PROVIDERS.md` |
| Object storage | `STORAGE_PROVIDER`       | `local`       | Supabase Storage (private bucket) |
| Jobs           | `JOB_RUNNER`             | `inline`      | PostgreSQL-backed worker  |
| Error monitoring | `ERROR_MONITOR_PROVIDER` | `console`     | not implemented — see `docs/ERROR_MONITORING.md` |

Rationale: the entire application must be demonstrable with no Docker, no
paid credentials, and no third-party accounts on a local machine (this
constraint is real on the primary dev machine — no Docker available, so
`supabase start` is not an option). Real adapters are documented and
credential-gated.

### Auth decision

`AUTH_PROVIDER=local` implements full email/password auth against
PostgreSQL (scrypt-hashed passwords, HMAC-signed session cookies,
server-side session table). It is not a stub: it is the local/e2e auth
backend. `AUTH_PROVIDER=supabase` uses `@supabase/ssr`. In both cases the
**application role comes from the `User.role` column in PostgreSQL** —
auth-provider metadata can never grant ADMIN.

### Durable jobs decision

PostgreSQL-backed job table (`Job` model) — no external queue service.
`JOB_RUNNER=inline` executes synchronously behind the same abstraction for
local mock mode; `worker` mode polls with `FOR UPDATE SKIP LOCKED`,
idempotency keys, attempt counts, and failure states.

## Deterministic engine invariants

- Eligibility gates (`eligibility.ts`) run before scoring, before bundle
  entry, on every swap, and at plan validation. Explicit rejection reasons.
- Scoring (`scoring.ts`) is a configurable 100-point heuristic over already
  eligible products; weights must sum to 100.
- Bundles (`bundle.ts`) are constructed greedily and deterministically,
  cannot exceed budget, snapshot prices at entry, enforce a bundle-level
  outlet cap under LIMITED_OUTLETS, and are revalidated after every change.
- Published plan versions are immutable; catalog price changes never mutate
  them (`persistPlan`, `src/lib/plans/persist.ts`, re-validates and snapshots
  prices before every write).

## Cross-cutting concerns (Milestone 13)

- **Rate limiting** — `src/lib/security/rate-limit.ts`, an in-memory
  fixed-window limiter behind a `rateLimit(key, options)` function that
  every call site (sign-in, sign-up, share views, merchant redirects,
  image uploads) is written against, so swapping in a shared store later
  touches one file. See docs/DEPLOYMENT.md "Rate limiting: single-instance
  boundary".
- **CSP / security headers** — static headers in `next.config.ts`; the
  per-request CSP (needs a fresh nonce every time) lives in `src/proxy.ts`.
- **CSRF** — Server Actions get Next.js's built-in Origin check for free;
  the two mutating Route Handlers that aren't Server Actions call
  `isTrustedOrigin()` (`src/lib/security/csrf.ts`) explicitly.
- **Error monitoring** — `src/lib/error-monitor/`, same provider-boundary
  shape as auth/storage/AI/images.

## Generation pipeline

Nine stages recorded per run in `GenerationRun` (idempotency key, project
version, provider, model, prompt version, input, schema-validated output,
status, attempts, timings). Structured output only — raw model text is never
rendered. A failed visualization never destroys a valid room plan (separate
stages, separate failure states).

## Migration policy

Real Prisma migrations from Milestone 1 onward (`prisma migrate dev`),
committed to `prisma/migrations/`. The Phase 0 snapshot intentionally ships
schema-only so the first migration is created against a clean database.
