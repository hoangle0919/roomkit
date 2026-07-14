# ROOMKIT — Threat Model

Scope: private beta. Assets ordered by sensitivity. Revisited at Milestone
13 (production hardening) — see the checklist at the bottom for what was
actually implemented and verified, versus what remains a documented
non-goal for the beta.

## Assets

1. **Private room photographs** — the most sensitive asset. Photos of real
   homes can reveal location, wealth, habits, and other occupants.
2. **User accounts and sessions.**
3. **Project intake data** (budget, address-adjacent details in notes).
4. **Admin capabilities** (approval, catalog, other users' data).
5. **Provider credentials** (Anthropic, Supabase service role).

## Trust boundaries

- Browser ↔ server actions / route handlers (untrusted input, always Zod-parsed).
- App ↔ PostgreSQL (parameterized via Prisma).
- App ↔ AI providers (untrusted *output* — schema-validated, never executed
  or rendered raw; never authoritative for eligibility).
- App ↔ object storage (private keys, signed URL mint gated by ownership).
- Public share links ↔ anonymous readers (serializer allowlist).

## Key threats and mitigations

| # | Threat | Mitigation |
|---|--------|------------|
| T1 | IDOR on projects/images (changing IDs in URLs) | Every query scoped by `ownerId` from the server session; ownership checked before minting signed URLs; adversarial tests 1–2 |
| T2 | Privilege escalation to ADMIN via client-editable metadata | Role lives only in `User.role` (PostgreSQL); auth-provider metadata ignored; server actions re-check role; adversarial tests 5, 19 |
| T3 | Malicious file upload (renamed executables, decompression bombs, oversized files) | MIME + magic-byte checks, size and pixel limits, decode validation, private storage, no public URLs; adversarial tests 3–4 |
| T4 | Private image leakage via share links or analytics | Public serializer allowlist (approved fields + concept images only); originals never serialized; analytics carries no image URLs/tokens; adversarial test 20 |
| T5 | AI output injection (malformed JSON, over-budget bundles, restricted products) | Structured output only, Zod-validated; deterministic re-validation of every plan; eligibility engine is the sole authority; adversarial tests 6–8 |
| T6 | Session/token leakage in logs | Logging foundation redacts tokens and never logs session cookies or signed URLs |
| T7 | Share-token brute force / scraping | Tokens are long random values, stored **hashed** (SHA-256), revocable; `/share/[token]` is rate-limited per IP in `src/proxy.ts` (60 views/min) — adversarial test 11 |
| T8 | Duplicate/racing generation requests double-charging providers | Idempotency keys on runs and jobs; unique constraints; adversarial test 14 |
| T9 | Secrets committed to the repo | `.env*` gitignored (except `.env.example`); CI has no real secrets; documented never-commit list |
| T10 | Orphaned images after deletion | Deletion flows remove storage objects and rows; verified by adversarial test 12 |
| T11 | Credential stuffing against one account | `signInAction` throttles per target email (8/10min) — survives IP rotation, never collides across accounts; `src/lib/security/rate-limit.ts` |
| T12 | Signup/merchant-redirect spam or resource abuse | `signUpAction` throttles per IP (100/5min); `/api/out/[productId]` throttles per IP (60/min) in `src/proxy.ts` |
| T13 | Reflected/stored XSS via script injection | CSP `script-src` is nonce + `'strict-dynamic'` per request (`src/proxy.ts`); no `dangerouslySetInnerHTML` anywhere in the codebase |
| T14 | Clickjacking | `X-Frame-Options: DENY` and CSP `frame-ancestors 'none'` (`next.config.ts`, `src/proxy.ts`) |
| T15 | CSRF against cookie-authenticated mutations | Server Actions get Next.js's built-in Origin check for free; the two mutating Route Handlers that aren't Server Actions (`images` upload/delete) call `isTrustedOrigin()` explicitly; the session cookie is also `SameSite=Lax` |
| T16 | Unhandled exceptions lost with no operational visibility | `src/lib/error-monitor` — every terminal job failure and every client error boundary reports through it; console sink today, Sentry-shaped boundary for later (`docs/ERROR_MONITORING.md`) |

## Milestone 13 hardening checklist

- [x] Rate limiting: sign-in (per email), sign-up (per IP), share views (per
      IP), merchant redirects (per IP), image uploads (per user).
- [x] Security headers: CSP (nonce script-src, `frame-ancestors 'none'`),
      `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
      `Permissions-Policy`, `Strict-Transport-Security`.
- [x] CSRF: Server Actions covered by Next.js; Route Handlers that mutate
      state carry an explicit Origin check.
- [x] Error monitoring boundary with a working local sink, wired into job
      failures and client error boundaries.
- [x] Authorization audit (all `actions.ts`/`route.ts`/`page.tsx` under
      `src/app`, plus the shared query/deletion/sharing helpers) — no
      exploitable IDOR found. One documented architectural note below.
- [x] Data-integrity audit: `Feedback.projectId` had no FK/cascade —
      feedback survived project and account deletion, contradicting the
      stated deletion guarantee. Fixed with a real migration
      (`prisma/migrations/20260713192950_feedback_project_cascade`) adding
      `onDelete: Cascade` and an index.
- [x] Full regression pass: unit, integration, and the full Playwright
      suite (desktop + mobile) green after the above changes.

### Known architectural limitation (not a live exploit)

`deleteProjectDeep`, `deleteAccountDeep`, `swapProductInPlan`,
`setAlreadyOwned`, `persistPlan`, and the `share.ts` link helpers accept a
bare `projectId`/`planId` and trust the caller to have already verified
ownership — they don't re-check internally the way `getOwnedProject` does.
Every current call site checks ownership first (verified in the M13 audit),
so there is no exploitable path today. A future caller that skips the
check would have no compiler or runtime signal. Acceptable for the beta's
current call-site count; if the caller surface grows, thread `ownerId`
through these helpers the same way `queries.ts` does.

## Non-goals for the beta

- No payment processing (external merchant links only).
- No multi-tenant orgs; single-admin operations model.
- DDoS resistance beyond the in-memory rate limits above is out of scope —
  they bound a single Node instance; see docs/DEPLOYMENT.md "Scaling rate
  limits" for what a multi-instance deployment would need instead.
- No WAF / bot-detection layer.
