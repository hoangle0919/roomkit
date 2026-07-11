# ROOMKIT — Product Requirements (Phase 0)

## What ROOMKIT is

ROOMKIT is an AI-assisted room-transformation and commerce platform for
students, renters, and people living in small spaces. A user uploads photos of
their actual room, provides a budget, style preferences, dimensions,
priorities, and rental restrictions, and receives:

1. A realistic concept visualization of their own room.
2. A renter-safe design plan.
3. A coordinated bundle of purchasable products.
4. Exact product-placement instructions.
5. Installation guidance.
6. Lower-cost and upgraded alternatives.
7. A transparent estimated total cost.

## Audience

College students, international students, renters, dorm residents, people in
small bedrooms, users who cannot drill or paint, rooms with limited electrical
outlets, budgets around **$75–$500**.

The product must prioritize realism, affordability, rental safety, privacy,
and product compatibility.

## The critical product rule

**AI never determines whether a product is eligible.** The recommendation flow
is fixed:

1. Deterministic application logic removes incompatible products
   (`src/lib/recommendation/eligibility.ts`).
2. Eligible products receive configurable scores
   (`src/lib/recommendation/scoring.ts`).
3. AI may help assemble and explain a coherent bundle (behind
   `src/lib/ai/provider.ts`).
4. Deterministic application logic validates the resulting plan
   (`src/lib/recommendation/bundle.ts` → `validateBundle`).
5. A human administrator reviews and approves it during the beta.

Hard constraints that style or AI reasoning can never override: budget, no
drilling, no adhesive, no floor lamps, no wall-mounted products, product
dimensions, product availability, electrical restrictions, retained
furniture, room compatibility, missing product data.

## Domain vocabulary

- **Room types**: bedroom, dorm room, study corner, living room, shared
  bedroom.
- **Styles**: warm minimal, dark ambient, japandi, soft modern, cozy student,
  clean neutral.
- **Restrictions**: no drilling, no painting, no adhesive, limited outlets,
  preserve furniture, shared room, temporary lease, no floor lamps, no
  wall-mounted products.
- **Priorities**: better lighting, better study setup, more storage, visual
  warmth, cable management, better sleep environment, better video-call
  background.

Canonical enum values live in `src/lib/domain/enums.ts` and mirror
`prisma/schema.prisma`.

## Representation rules

- Money: integer **cents**, USD only for the beta.
- Physical dimensions: integer **centimeters**.
- Scores: internal 0–100 heuristic, never shown to users as a compatibility
  percentage.
- Room images: private storage keys + short-lived signed URLs, never
  permanent public URLs.
- Visualizations: always labeled *"AI concept visualization — not an exact
  guarantee."*

## Project lifecycle

DRAFT → SUBMITTED → PROCESSING → NEEDS_REVIEW → APPROVED → DELIVERED, with
NEEDS_INFO (admin requests more information), FAILED (retryable), and
ARCHIVED (terminal). Transitions are enforced server-side
(`src/lib/projects/status.ts`); the client can request actions, never set
status.

## Private-beta definition of done

See the master checklist in `docs/ACCEPTANCE_TESTS.md`. Every milestone must
leave the repository runnable, tested, and honestly documented — no
placeholder functionality hidden behind polished UI.
