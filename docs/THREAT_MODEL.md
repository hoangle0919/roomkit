# ROOMKIT — Threat Model (Phase 0)

Scope: private beta. Assets ordered by sensitivity.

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
| T7 | Share-token brute force | Tokens are long random values, stored **hashed** (SHA-256), revocable, rate-limited in Milestone 13 |
| T8 | Duplicate/racing generation requests double-charging providers | Idempotency keys on runs and jobs; unique constraints; adversarial test 14 |
| T9 | Secrets committed to the repo | `.env*` gitignored (except `.env.example`); CI has no real secrets; documented never-commit list |
| T10 | Orphaned images after deletion | Deletion flows remove storage objects and rows; verified by adversarial test 12 |

## Non-goals for the beta

- No payment processing (external merchant links only).
- No multi-tenant orgs; single-admin operations model.
- DDoS resistance beyond basic rate limiting is out of scope.

Revisit at Milestone 13 with a full checklist pass and update this document
with what was actually implemented and verified.
