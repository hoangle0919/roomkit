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
no credentials.

`AI_PROVIDER=anthropic` — `src/lib/ai/anthropic.ts`, the production
adapter (official `@anthropic-ai/sdk`). Env validation requires
`ANTHROPIC_API_KEY`; `AI_MODEL` defaults to `claude-opus-4-8`.

Production adapter properties:

- **Structured outputs** — every call uses `output_config.format` with the
  stage's Zod schema (`zodOutputFormat`), so the API enforces the JSON
  shape server-side and the SDK re-validates client-side
  (`messages.parse`). Raw model text never reaches the app.
- **Adaptive thinking** (`thinking: {type: "adaptive"}`) with cost-aware
  per-stage `max_tokens` caps (2k–8k; all non-streaming safe).
- **Timeouts and retries** — 120 s request timeout; SDK auto-retries
  connection errors and 408/409/429/5xx twice; schema failures and
  `refusal` stop reasons surface as typed stage errors that the pipeline
  records and the admin sees.
- **No eligibility authority** — the model only ever sees the
  deterministically selected bundle as a fixed digest (ids, snapshot
  prices, quantities) and its system prompt forbids adding, removing, or
  repricing items; the output schemas carry no priced fields.
- **Vision** — room photos load from private storage server-side and are
  passed as base64 image blocks; images stay out of logs and prompts are
  never persisted with image bytes.
- **Facts vs inference** — photo-derived observations are
  `MODEL_INFERENCE` entries with confidence levels per the schemas.

Unit tests fake the SDK client (`tests/unit/anthropic-adapter.test.ts`) so
the adapter is fully testable with no key; live traffic requires only
setting the two env vars.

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

## Visualization provider

`IMAGE_PROVIDER=mock` (default) — `src/lib/images/mock.ts`. A real render
path, honestly labeled: it loads the user's actual room photo from private
storage, applies a deterministic warm concept grade, stamps
“AI CONCEPT VISUALIZATION (MOCK) — NOT AN EXACT GUARANTEE” across the
bottom, and stores the output under
`projects/{id}/visualizations/v{n}/concept.webp` — never touching the
original. Provider, model, and prompt version are recorded on the plan.

The render stage (`VISUALIZATION_RENDER`) is deliberately isolated in the
pipeline: a failure or timeout (120 s default) records a FAILED run and
marks `visualizationStatus=FAILED` on the plans, but the validated room
plan always survives and the project still reaches review. Regenerating
re-attempts only failed stages.

Concept images are served exclusively through short-lived HMAC-signed URLs
(`/api/plans/{id}/visualization`), minted after ownership/admin checks —
same access model as room photos.

**Known limitation:** a production image-editing adapter
(`IMAGE_PROVIDER=gemini`) is reserved in the env schema but not yet
implemented — selecting it throws a clear error. The provider boundary
(`src/lib/images/provider.ts`) is the integration point; a real adapter
must use the uploaded room image, preserve geometry/doors/windows/closets/
fixtures/retained furniture, apply only approved changes, store output
separately, and record model + prompt version. UI language must always say
“AI concept visualization — not an exact guarantee.”
