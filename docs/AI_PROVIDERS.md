# ROOMKIT — AI Providers & Generation Pipeline

## The boundary

All text-model work goes through `TextModelProvider`
(`src/lib/ai/provider.ts`): profile normalization, photo analysis, design
strategy, bundle explanation, installation planning, constraint-review
assistance, and visualization-prompt construction. Providers return
schema-validated structured data (`src/lib/schemas/ai.ts`) — raw model text
is never rendered or persisted as a result.

**Providers never decide eligibility.** Product filtering, selection,
budget math, and plan validation are deterministic
(`src/lib/recommendation/*`); the provider explains and assembles around
decisions already made. Deterministic validation re-runs before any plan is
persisted, and the constraint-review stage can only *add* warnings — it
cannot clear a violation.

## Selection

`AI_PROVIDER=mock` (default) — `src/lib/ai/mock.ts`, a deterministic
provider seeded from the actual project inputs. The full product runs with
no credentials. `AI_PROVIDER=anthropic` — production adapter, Milestone 9;
env validation requires `ANTHROPIC_API_KEY` when selected.

## Pipeline stages

`src/lib/pipeline/run.ts` — nine recorded stages per project version:

| # | Stage | Authority |
|---|-------|-----------|
| 1 | INPUT_NORMALIZATION | provider |
| 2 | ROOM_ANALYSIS | provider |
| 3 | DESIGN_STRATEGY | provider |
| 4 | PRODUCT_FILTERING | **deterministic** |
| 5 | PRODUCT_SELECTION | **deterministic** (tiered bundles) |
| 6 | PLAN_GENERATION | provider explains, deterministic persists |
| 7 | CONSTRAINT_VALIDATION | **deterministic** (+ advisory provider review) |
| 8 | VISUALIZATION_PROMPT | provider (render in M10) |
| 9 | HUMAN_REVIEW | human — project moves to NEEDS_REVIEW |

Each stage writes a `GenerationRun` with idempotency key
`projectId:vN:STAGE`, provider/model/prompt version, input, structured
output, status, attempt count, error, and timings. Re-running the pipeline
reuses SUCCEEDED stages and retries failed ones (independent stage
recovery). A failed stage marks the project FAILED — visibly, never
silently. A failed visualization can never destroy a plan: they are
separate stages with separate failure states.

## Jobs

`src/lib/jobs/` — PostgreSQL-backed (`Job` table), idempotency-keyed,
attempt-counted with exponential backoff.

- `JOB_RUNNER=inline` (default): the job row is written first, then executed
  synchronously — same durability trail, no extra process. Used locally and
  in e2e.
- `JOB_RUNNER=worker`: run `npx tsx scripts/worker.ts` alongside the app;
  it polls every 2 s with an optimistic claim (QUEUED→RUNNING flip), so
  running multiple workers is safe.

Duplicate generation requests coalesce on the job idempotency key
(`generate_plan:projectId:vN`); admin-driven retry/regenerate re-arms
terminal jobs while concurrent duplicates still execute exactly once.

## Triggering

Admin "Start processing" (SUBMITTED→PROCESSING) enqueues generation; the
same applies to retry from FAILED and regenerate from NEEDS_REVIEW.
Regeneration for the same project version reuses recorded stages — a new
project version (user resubmission) generates fresh runs end to end.
