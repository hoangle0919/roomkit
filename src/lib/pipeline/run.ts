// Generation pipeline: nine recorded stages from immutable snapshot to
// human review. Deterministic logic owns eligibility, selection, and
// validation; the text provider only analyzes, assembles, and explains.
//
// Every stage writes a GenerationRun keyed by projectId:version:stage —
// re-running the pipeline reuses SUCCEEDED stages (independent stage
// recovery, duplicate-request safety) and re-attempts failed ones.

import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { textProvider } from "@/lib/ai";
import type { RoomImageRef, TextModelProvider } from "@/lib/ai/provider";
import { imageProvider } from "@/lib/images";
import type { ImageGenerationProvider } from "@/lib/images/provider";
import { toCatalogProduct } from "@/lib/catalog/mapper";
import type { GenerationStage } from "@/generated/prisma/client";
import { log } from "@/lib/log";
import { persistPlan } from "@/lib/plans/persist";
import { applyTransition } from "@/lib/projects/transitions";
import { filterEligibleProducts } from "@/lib/recommendation/eligibility";
import { buildTieredBundles } from "@/lib/recommendation/tiers";
import { validateBundle } from "@/lib/recommendation/bundle";
import type { ScoringContext } from "@/lib/recommendation/types";
import type {
  BundleExplanation,
  DesignStrategy,
  InstallationPlan,
  NormalizedRoomProfile,
  RoomAnalysis,
} from "@/lib/schemas/ai";
import { mintSignedImagePath } from "@/lib/storage/signed-url";
import type { RetainedFurnitureItem } from "@/lib/recommendation/types";

interface SnapshotShape {
  version: number;
  intake: {
    roomType: ScoringContext["roomType"];
    budgetCents: number;
    roomWidthCm: number;
    roomLengthCm: number;
    roomHeightCm: number;
    styles: ScoringContext["styles"];
    colorPreferences: string[];
    restrictions: ScoringContext["restrictions"];
    priorities: ScoringContext["priorities"];
    retainedFurniture: RetainedFurnitureItem[];
    notes?: string | null;
  };
  images: { imageId: string; objectKey: string }[];
}

export class StageFailedError extends Error {
  constructor(
    public readonly stage: GenerationStage,
    message: string,
  ) {
    super(`Stage ${stage} failed: ${message}`);
    this.name = "StageFailedError";
  }
}

// Runs one stage with idempotent reuse and full run recording.
async function runStage<T>(
  projectId: string,
  version: number,
  stage: GenerationStage,
  provider: string,
  model: string | null,
  promptVersion: string | null,
  input: Prisma.InputJsonValue,
  execute: () => Promise<T>,
): Promise<T> {
  const idempotencyKey = `${projectId}:v${version}:${stage}`;
  const existing = await prisma.generationRun.findUnique({
    where: { idempotencyKey },
  });
  if (existing?.status === "SUCCEEDED" && existing.output !== null) {
    return existing.output as T;
  }

  const run =
    existing ??
    (await prisma.generationRun.create({
      data: {
        projectId,
        stage,
        idempotencyKey,
        projectVersion: version,
        provider,
        model,
        promptVersion,
        input,
        status: "PENDING",
      },
    }));

  await prisma.generationRun.update({
    where: { id: run.id },
    data: {
      status: "RUNNING",
      startedAt: new Date(),
      attemptCount: { increment: 1 },
      provider,
      model,
      promptVersion,
      error: null,
    },
  });

  try {
    const output = await execute();
    await prisma.generationRun.update({
      where: { id: run.id },
      data: {
        status: "SUCCEEDED",
        output: output as Prisma.InputJsonValue,
        completedAt: new Date(),
      },
    });
    return output;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await prisma.generationRun.update({
      where: { id: run.id },
      data: { status: "FAILED", error: message, completedAt: new Date() },
    });
    throw new StageFailedError(stage, message);
  }
}

const RENDER_TIMEOUT_MS = 120_000;

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export async function runGenerationPipeline(
  projectId: string,
  options: {
    provider?: TextModelProvider;
    imageProvider?: ImageGenerationProvider;
    renderTimeoutMs?: number;
  } = {},
): Promise<{ planIds: string[] }> {
  const provider = options.provider ?? textProvider();
  const renderProvider = () => options.imageProvider ?? imageProvider();
  const project = await prisma.project.findFirstOrThrow({
    where: { id: projectId, deletedAt: null },
  });
  if (project.status !== "PROCESSING") {
    // Idempotent re-entry: a duplicate request arriving after the pipeline
    // already completed this version settles as a no-op with the same
    // result instead of disturbing downstream states (adversarial 14).
    const completed = await prisma.generationRun.findUnique({
      where: {
        idempotencyKey: `${projectId}:v${project.version}:PLAN_GENERATION`,
      },
    });
    if (completed?.status === "SUCCEEDED" && Array.isArray(completed.output)) {
      return { planIds: completed.output as string[] };
    }
    throw new Error(
      `Pipeline requires PROCESSING status, found ${project.status}`,
    );
  }
  const snapshot = project.submittedSnapshot as unknown as SnapshotShape | null;
  if (!snapshot?.intake) {
    throw new Error("Project has no submitted snapshot");
  }
  const version = project.version;
  const meta = {
    p: provider.name,
    m: null as string | null,
    v: null as string | null,
  };

  const scoringCtx: ScoringContext = {
    budgetCents: snapshot.intake.budgetCents,
    roomType: snapshot.intake.roomType,
    roomWidthCm: snapshot.intake.roomWidthCm,
    roomLengthCm: snapshot.intake.roomLengthCm,
    roomHeightCm: snapshot.intake.roomHeightCm,
    restrictions: snapshot.intake.restrictions,
    retainedFurniture: snapshot.intake.retainedFurniture,
    styles: snapshot.intake.styles,
    colorPreferences: snapshot.intake.colorPreferences,
    priorities: snapshot.intake.priorities,
  };

  try {
    // 1 — input normalization (provider, schema-validated).
    const profile = await runStage<NormalizedRoomProfile>(
      projectId,
      version,
      "INPUT_NORMALIZATION",
      provider.name,
      meta.m,
      meta.v,
      { intake: snapshot.intake } as unknown as Prisma.InputJsonValue,
      async () => {
        const result = await provider.normalizeRoomProfile({
          intake: scoringCtx,
          notes: snapshot.intake.notes ?? null,
        });
        meta.m = result.meta.model;
        meta.v = result.meta.promptVersion;
        return result.data;
      },
    );

    // 2 — room analysis over the snapshot's image set.
    const imageRefs: RoomImageRef[] = snapshot.images.map((img) => ({
      imageId: img.imageId,
      uri: mintSignedImagePath(img.imageId, "original"),
      mimeType: "image/*",
    }));
    const analysis = await runStage<RoomAnalysis>(
      projectId,
      version,
      "ROOM_ANALYSIS",
      provider.name,
      meta.m,
      meta.v,
      { imageIds: snapshot.images.map((i) => i.imageId) },
      async () =>
        (await provider.analyzeRoomPhotos({ profile, images: imageRefs }))
          .data,
    );

    // 3 — design strategy.
    const strategy = await runStage<DesignStrategy>(
      projectId,
      version,
      "DESIGN_STRATEGY",
      provider.name,
      meta.m,
      meta.v,
      { conceptFor: profile.roomType },
      async () =>
        (await provider.generateDesignStrategy({ profile, analysis })).data,
    );

    // 4 — deterministic product filtering. AI has no vote here.
    const catalogRows = await prisma.product.findMany({
      where: { active: true },
    });
    const catalog = catalogRows.map(toCatalogProduct);
    const filtering = await runStage(
      projectId,
      version,
      "PRODUCT_FILTERING",
      "deterministic",
      null,
      null,
      { catalogSize: catalog.length },
      async () => {
        const { eligible, rejected } = filterEligibleProducts(
          catalog,
          scoringCtx,
        );
        return {
          eligibleIds: eligible.map((p) => p.id),
          rejections: rejected.map((r) => ({
            productId: r.product.id,
            reasons: r.reasons.map((reason) => reason.code),
          })),
        };
      },
    );

    // 5 — deterministic selection into tiered bundles.
    const eligibleSet = new Set(filtering.eligibleIds);
    const eligibleCatalog = catalog.filter((p) => eligibleSet.has(p.id));
    const tiers = await runStage(
      projectId,
      version,
      "PRODUCT_SELECTION",
      "deterministic",
      null,
      null,
      { eligibleCount: eligibleCatalog.length },
      async () => {
        const built = buildTieredBundles(eligibleCatalog, scoringCtx);
        return {
          tiers: Object.fromEntries(
            Object.entries(built.tiers).map(([tier, value]) => [
              tier,
              {
                budgetCents: value.budgetCents,
                totalCents: value.bundle.totalCents,
                itemIds: value.bundle.items.map((i) => i.product.id),
              },
            ]),
          ),
        };
      },
    );

    // Rebuild the actual bundle objects deterministically (stage output
    // stores the audit trail; the builder is pure so results are identical).
    const rebuilt = buildTieredBundles(eligibleCatalog, scoringCtx);

    // 6 — plan generation: provider explains; deterministic logic persists.
    const planIds = await runStage<string[]>(
      projectId,
      version,
      "PLAN_GENERATION",
      provider.name,
      meta.m,
      meta.v,
      { tierSummary: tiers as unknown } as Prisma.InputJsonValue,
      async () => {
        const ids: string[] = [];
        for (const tier of ["STANDARD", "LOWER_BUDGET", "UPGRADED"] as const) {
          const { bundle, budgetCents } = rebuilt.tiers[tier];
          if (bundle.items.length === 0) continue;
          const tierCtx = { ...scoringCtx, budgetCents };
          const explanation: BundleExplanation = (
            await provider.explainBundle({ profile, strategy, bundle })
          ).data;
          const installation: InstallationPlan = (
            await provider.generateInstallationPlan({
              profile,
              analysis,
              bundle,
            })
          ).data;
          const plan = await persistPlan({
            projectId,
            projectVersion: version,
            tier,
            bundle,
            ctx: tierCtx,
            provider: provider.name,
            model: meta.m ?? undefined,
            promptVersion: meta.v ?? undefined,
            content: {
              conceptTitle: strategy.conceptTitle,
              summary: strategy.summary,
              colorPalette: strategy.colorPalette,
              lightingPlan: strategy.lightingPlan,
              layoutPlan: strategy.layoutPlan,
              warnings: strategy.warnings,
              narrative: explanation.narrative,
              installation,
              tierBudgetCents: budgetCents,
            } as unknown as Prisma.InputJsonValue,
          });
          await prisma.roomPlan.update({
            where: { id: plan.id },
            data: {
              conceptTitle: strategy.conceptTitle,
              summary: strategy.summary,
            },
          });
          // Attach provider rationale/placement to the persisted items.
          for (const item of explanation.items) {
            await prisma.bundleItem.updateMany({
              where: { planId: plan.id, productId: item.productId },
              data: { rationale: item.rationale, placement: item.placement },
            });
          }
          ids.push(plan.id);
        }
        if (ids.length === 0) {
          throw new Error("No tier produced a non-empty bundle");
        }
        return ids;
      },
    );

    // 7 — deterministic constraint validation + advisory provider review.
    await runStage(
      projectId,
      version,
      "CONSTRAINT_VALIDATION",
      "deterministic",
      null,
      null,
      { planIds },
      async () => {
        const results: Record<string, unknown>[] = [];
        for (const tier of ["STANDARD", "LOWER_BUDGET", "UPGRADED"] as const) {
          const { bundle, budgetCents } = rebuilt.tiers[tier];
          if (bundle.items.length === 0) continue;
          const validation = validateBundle(bundle, {
            ...scoringCtx,
            budgetCents,
          });
          if (!validation.valid) {
            throw new Error(
              `${tier} bundle failed validation: ${validation.violations
                .map((v) => v.code)
                .join(", ")}`,
            );
          }
          const review = await provider.reviewConstraints({
            profile,
            bundle,
            deterministicViolations: [],
          });
          results.push({
            tier,
            valid: true,
            advisoryWarnings: review.data.additionalWarnings,
          });
        }
        return { results };
      },
    );

    // 8 — visualization prompt.
    const vizPrompt = await runStage(
      projectId,
      version,
      "VISUALIZATION_PROMPT",
      provider.name,
      meta.m,
      meta.v,
      { forPlan: planIds[0] },
      async () =>
        (
          await provider.buildVisualizationPrompt({
            profile,
            analysis,
            strategy,
            bundle: rebuilt.tiers.STANDARD.bundle,
          })
        ).data,
    );

    // 8b — visualization render. Deliberately isolated: a failed or
    // timed-out render records a FAILED stage and marks the plans, but the
    // validated room plan always survives and review proceeds
    // (adversarial tests 13 and 18).
    try {
      await runStage(
        projectId,
        version,
        "VISUALIZATION_RENDER",
        renderProvider().name,
        null,
        null,
        { sourceImage: snapshot.images[0]?.imageId ?? null },
        async () => {
          const sourceKey = snapshot.images[0]?.objectKey;
          if (!sourceKey) throw new Error("Snapshot has no source image");
          const result = await withTimeout(
            renderProvider().generateConceptVisualization({
              projectId,
              sourceImageKey: sourceKey,
              sourceMimeType: "image/*",
              prompt: vizPrompt,
              idempotencyKey: `${projectId}:v${version}:render`,
              outputKeyPrefix: `projects/${projectId}/visualizations/v${version}`,
            }),
            options.renderTimeoutMs ?? RENDER_TIMEOUT_MS,
            "visualization render timed out",
          );
          if (result.status === "FAILED") {
            throw new Error(result.error);
          }
          await prisma.roomPlan.updateMany({
            where: { id: { in: planIds } },
            data: {
              visualizationKey: result.outputKey,
              visualizationStatus: "SUCCEEDED",
              visualizationProvider: result.provider,
              visualizationModel: result.model,
              visualizationPromptVersion: result.promptVersion,
            },
          });
          return {
            outputKey: result.outputKey,
            provider: result.provider,
            model: result.model,
          };
        },
      );
    } catch (error) {
      await prisma.roomPlan.updateMany({
        where: { id: { in: planIds } },
        data: { visualizationStatus: "FAILED" },
      });
      log.warn("pipeline.visualization_failed", {
        projectId,
        message: error instanceof Error ? error.message : String(error),
      });
    }

    // 9 — human review gate: recorded, and the project moves to the queue.
    await runStage(
      projectId,
      version,
      "HUMAN_REVIEW",
      "human",
      null,
      null,
      { planIds },
      async () => ({ queuedAt: new Date().toISOString() }),
    );
    await applyTransition({ projectId, to: "NEEDS_REVIEW", actor: "SYSTEM" });

    log.info("pipeline.completed", { projectId, version, plans: planIds.length });
    return { planIds };
  } catch (error) {
    // A failed stage fails the project visibly — never silently.
    await applyTransition({ projectId, to: "FAILED", actor: "SYSTEM" }).catch(
      () => undefined,
    );
    throw error;
  }
}
