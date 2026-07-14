# ROOMKIT

AI-assisted room transformation for students and renters. Upload photos of
your real room, set a budget and rental restrictions, and get a renter-safe
design plan: a concept visualization, a shoppable product bundle, placement
and installation guidance, and lower-budget / upgraded alternatives.

**Status: private beta, feature-complete.** Auth, the intake wizard, image
upload, submission/review, the admin queue, the deterministic
recommendation engine, the AI planning pipeline (mock + Anthropic), room
visualization, the results/bundle editor, sharing/deletion/analytics, and
production hardening (rate limiting, CSP, CSRF, error monitoring) are all
implemented on `feat/roomkit-private-beta` — see `docs/ACCEPTANCE_TESTS.md`
for the full milestone and adversarial-test matrix.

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
- `docs/THREAT_MODEL.md` — assets, trust boundaries, mitigations, M13 hardening checklist
- `docs/ACCEPTANCE_TESTS.md` — test matrix incl. 20 adversarial scenarios
- `docs/DEPLOYMENT.md` — local setup, production targets, rate-limit scaling, backups, pre-launch checklist
- `docs/AI_PROVIDERS.md` — text-model provider boundary (mock vs. Anthropic)
- `docs/AUTH.md` — auth provider boundary (local vs. Supabase)
- `docs/STORAGE.md` — object storage boundary and signed-URL scheme
- `docs/ERROR_MONITORING.md` — exception-reporting boundary

## Known limitations (beta)

- **Image generation is mocked** (`IMAGE_PROVIDER=mock`) — a real
  Gemini-based adapter isn't implemented; see `docs/AI_PROVIDERS.md`.
- **Error monitoring is local-only** (`ERROR_MONITOR_PROVIDER=console`) — no
  hosted Sentry adapter is implemented; see `docs/ERROR_MONITORING.md`.
- **Rate limiting is single-instance** (in-memory) — see "Rate limiting:
  single-instance boundary" in `docs/DEPLOYMENT.md` for the scaling path.
- **No payment processing** — merchant links are external click-throughs
  only; no checkout happens on-platform.
- **Single-admin operations model** — no multi-tenant orgs or per-admin
  permission tiers.
