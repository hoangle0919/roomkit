# ROOMKIT — Acceptance-Test Matrix (Phase 0)

Status legend: `P0` = covered by Phase 0 unit tests, `M<n>` = to be covered
in that milestone, `—` = not yet covered.

## Unit coverage

| Area | Test file | Status |
|------|-----------|--------|
| Environment validation | `tests/unit/env.test.ts` | P0 |
| Product eligibility gates (all 11) | `tests/unit/eligibility.test.ts` | P0 |
| Scoring config + determinism | `tests/unit/scoring.test.ts` | P0 |
| Bundle build/budget/outlets/swaps/snapshots | `tests/unit/bundle.test.ts` | P0 |
| Status transitions (actor-scoped) | `tests/unit/status.test.ts` | P0 |
| AI structured-output validation | `tests/unit/ai-schemas.test.ts` | P0 |
| Seed catalog integrity (40 products) | `tests/unit/seed-products.test.ts` | P0 |
| Password hashing + session tokens | `tests/unit/auth-crypto.test.ts` | M1 ✓ |
| Log redaction (no tokens in logs) | `tests/unit/log.test.ts` | M1 ✓ |
| Authorization helpers | e2e + integration (see below) | M1 ✓ |
| Idempotency | `tests/integration/pipeline.test.ts` (stage reuse, duplicate coalescing) | M8 ✓ |
| Deletion logic | `tests/integration/sharing-deletion.test.ts` | M12 ✓ |

## Integration coverage (real PostgreSQL)

User synchronization (M1 ✓ — `tests/integration/user-sync.test.ts`:
idempotency, concurrency, email resync, role immunity), project ownership
(M2 ✓ — `tests/integration/projects.test.ts`: cross-user reads/writes blocked,
DRAFT-only wizard edits, list scoping), project creation (M2 ✓ — e2e wizard),
submission (M4 ✓ — `tests/integration/transitions.test.ts`: actor-scoped
transitions, retry no-ops, concurrency, snapshot immutability, readiness gate;
e2e: full submit flow, image lock, status probe), project creation (M2),
image access (M3), submission (M4), admin review (M5), product catalog (M6),
recommendation generation (M8), plan approval (M8), sharing (M12),
deletion (M12).

## Playwright flows

1. Homepage (M1) · 2. Sign-up/sign-in (M1) · 3. Project creation (M2) ·
4. Image upload (M3) · 5. Submission (M4) · 6. Admin review (M5) ·
7. Generated result (M8) · 8. Product swap (M11) · 9. Budget version (M11) ·
10. Share link (M12) · 11. Share revocation (M12) · 12. Project deletion
(M12) · 13. Mobile project flow (M13, plus per-milestone mobile checks).

## Mandatory adversarial tests

| # | Scenario | Milestone |
|---|----------|-----------|
| 1 | User changes project ID in URL | M2 ✓ (e2e: cross-user 404; integration: ownership-scoped reads/writes) |
| 2 | User changes image ID | M3 ✓ (e2e: unsigned 403, tampered sig 403, foreign delete 404, post-delete 404) |
| 3 | User uploads renamed non-image file | M3 ✓ (unit: magic bytes; e2e: 422 + visible error) |
| 4 | User uploads oversized image | M3 ✓ (unit + e2e: 11 MB → 413, 8500 px → 422) |
| 5 | Normal user visits admin route | M1 ✓ (e2e: 404, desktop + mobile) |
| 6 | AI recommends drilling product when no-drilling set | M8 ✓ (integration: no drilling product in any plan; deterministic filter is sole authority) |
| 7 | AI returns malformed JSON | M8 ✓ (integration: stage FAILED with recorded error, project FAILED, earlier stages preserved) |
| 8 | AI returns over-budget bundle | M8 ✓ (persistence re-validates and refuses; provider has no path to alter priced fields) |
| 9 | User swaps to oversized product | M11 ✓ (integration: swap rejected with explicit reason; engine P0) |
| 10 | Product becomes unavailable | M11 ✓ (integration: out-of-stock swap rejected; e2e swap options pre-filtered) |
| 11 | Share link revoked | M12 ✓ (integration: token rejected; e2e: anonymous 404 after revoke) |
| 12 | Deleted user images remain in storage | M12 ✓ (integration: bytes verified gone for originals, thumbs, visualizations; e2e: signed URL 404s) |
| 13 | Visualization provider times out | M10 ✓ (integration: stage FAILED with timeout error, plan intact, review proceeds) |
| 14 | Duplicate generation request | M8 ✓ (integration: stage runs exactly once per version; job keys coalesce) |
| 15 | Admin changes bundle after install-guide generation | M11 ✓ (integration: steps regenerated, removed product never referenced) |
| 16 | External product URL invalid | M6 ✓ (schema rejects non-https at entry; health check flags invalid + placeholder URLs; e2e) |
| 17 | Product price changes after publication | M11 ✓ (integration: published version untouched; swap snapshots current price into a new version) |
| 18 | Visualization fails while plan succeeds | M10 ✓ (integration: failed render never destroys the validated plan) |
| 19 | User self-assigns admin role | M1 ✓ (integration: role immune to identity payload; no role-granting surface exists) |
| 20 | Public serializer exposes original room image | M12 ✓ (integration: allowlist output carries no keys/ids/notes/email; e2e: no /api/images URL on share page) |

## Deliberate seed-data fixtures

- `runner-rug-jute`: missing dimensions (MISSING_DIMENSIONS gate; record
  repaired in M6 as the documented "repair incomplete records" exercise).
- `accent-chair-boucle`: OUT_OF_STOCK. `picture-ledge-drill`: DISCONTINUED.
  `extension-cord-flat-plug`: LOW_STOCK.
- Drill/adhesive/wall-mount/floor-lamp flags set on physically appropriate
  products so restriction gates always have live targets.
- All `productUrl` values use reserved `.example` domains as documented
  placeholders — replace with real merchant/affiliate URLs before beta
  launch (tracked for M6 validation, adversarial test 16).

## Private-beta definition of done

1. New user can register and sign in. 2. Create/save project. 3. Upload
private room images. 4. Enter budget/dimensions/style/priorities/
restrictions. 5. Submit. 6. Admin review. 7. Structured plan produced.
8. Deterministic eligibility enforced. 9. Bundle within budget. 10. Concept
visualization visible. 11. Product swap works. 12. Totals update accurately.
13. Installation guide stays synchronized. 14. Admin can edit and approve.
15. User can save and revisit. 16. Share link create/revoke. 17. Delete
projects and images. 18. Core desktop and mobile flows work. 19. Tests pass.
20. Build passes. 21. Fresh-clone setup docs work. 22. Known production
risks documented.
