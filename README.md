# ROOMKIT

AI-assisted room transformation for students and renters. Upload photos of
your real room, set a budget and rental restrictions, and get a renter-safe
design plan: a concept visualization, a shoppable product bundle, placement
and installation guidance, and lower-budget / upgraded alternatives.

**Status: Phase 0 foundation.** Domain engine, data model, provider
boundaries, docs, and tests are in place; application features land in
milestones on `feat/roomkit-private-beta` (see `docs/ACCEPTANCE_TESTS.md`).

## The one rule that defines the product

AI never decides whether a product is eligible. Deterministic logic filters
by budget, dimensions, rental restrictions, availability, and room
compatibility; scoring ranks what survives; AI only assembles and explains;
deterministic validation re-checks everything; a human admin approves during
the beta. See `docs/PRD.md`.

## Quick start

```bash
npm install
cp .env.example .env   # set DATABASE_URL + AUTH_SECRET (openssl rand -hex 32)
createdb roomkit_dev
npm run db:migrate && npm run db:seed
npm run dev
```

Local mock mode runs the full product with no Docker and no paid
credentials. Real providers (Supabase auth/storage, Anthropic) are
env-gated — see `docs/DEPLOYMENT.md`.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` / `typecheck` | ESLint / `tsc --noEmit` |
| `npm run test` | Vitest unit suite |
| `npm run test:integration` | Vitest against a real local PostgreSQL |
| `npm run test:e2e` | Playwright (desktop + mobile projects) |
| `npm run db:migrate` / `db:deploy` / `db:seed` / `db:studio` | Prisma |

## Documentation

- `docs/PRD.md` — product requirements and domain vocabulary
- `docs/ARCHITECTURE.md` — decisions, provider abstractions, invariants
- `docs/THREAT_MODEL.md` — assets, trust boundaries, mitigations
- `docs/ACCEPTANCE_TESTS.md` — test matrix incl. 20 adversarial scenarios
- `docs/DEPLOYMENT.md` — local setup and production targets
