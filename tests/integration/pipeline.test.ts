import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { mockTextProvider } from "@/lib/ai/mock";
import type { TextModelProvider } from "@/lib/ai/provider";
import { SEED_PRODUCTS } from "@/lib/catalog/seed-products";
import { enqueueGeneration } from "@/lib/pipeline/job";
import { runGenerationPipeline } from "@/lib/pipeline/run";
import { buildSubmissionSnapshot } from "@/lib/projects/submission";
import { productInputSchema } from "@/lib/schemas/product";

async function seedCatalog() {
  for (const raw of SEED_PRODUCTS) {
    const product = productInputSchema.parse(raw);
    await prisma.product.upsert({
      where: { slug: product.slug },
      create: product,
      update: product,
    });
  }
}

async function makeProcessingProject() {
  const user = await prisma.user.create({
    data: {
      authId: `auth_pipe_${Date.now()}_${Math.random()}`,
      email: `pipe-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`,
    },
  });
  const project = await prisma.project.create({
    data: {
      ownerId: user.id,
      name: "Pipeline target",
      roomType: "DORM_ROOM",
      budgetCents: 30_000,
      roomWidthCm: 300,
      roomLengthCm: 400,
      roomHeightCm: 250,
      styles: ["JAPANDI"],
      priorities: ["BETTER_LIGHTING", "VISUAL_WARMTH"],
      restrictions: ["NO_DRILLING"],
    },
  });
  const objectKey = `projects/${project.id}/images/x/original.jpg`;
  await prisma.projectImage.create({
    data: {
      projectId: project.id,
      status: "READY",
      objectKey,
      mimeType: "image/jpeg",
      sizeBytes: 1000,
    },
  });
  // Real bytes behind the snapshot image so the mock renderer can work.
  const sharp = (await import("sharp")).default;
  const { storageProvider } = await import("@/lib/storage");
  const photo = await sharp({
    create: { width: 640, height: 480, channels: 3, background: "#cbb9a2" },
  })
    .jpeg()
    .toBuffer();
  await storageProvider().put(objectKey, photo, "image/jpeg");
  const snapshot = await buildSubmissionSnapshot(project, 1);
  return prisma.project.update({
    where: { id: project.id },
    data: {
      status: "PROCESSING",
      submittedSnapshot: snapshot as Prisma.InputJsonValue,
      submittedAt: new Date(),
    },
  });
}

beforeEach(async () => {
  await prisma.generationRun.deleteMany();
  await prisma.job.deleteMany();
  await prisma.bundleItem.deleteMany();
  await prisma.roomPlan.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.projectImage.deleteMany();
  await prisma.project.deleteMany();
  await prisma.user.deleteMany();
  await seedCatalog();
});

describe("generation pipeline", () => {
  it("runs all stages, persists tiered plans, and queues human review", async () => {
    const project = await makeProcessingProject();
    const { planIds } = await runGenerationPipeline(project.id);
    expect(planIds.length).toBeGreaterThanOrEqual(2);

    const runs = await prisma.generationRun.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: "asc" },
    });
    const stages = runs.map((r) => r.stage);
    expect(stages).toEqual([
      "INPUT_NORMALIZATION",
      "ROOM_ANALYSIS",
      "DESIGN_STRATEGY",
      "PRODUCT_FILTERING",
      "PRODUCT_SELECTION",
      "PLAN_GENERATION",
      "CONSTRAINT_VALIDATION",
      "VISUALIZATION_PROMPT",
      "VISUALIZATION_RENDER",
      "HUMAN_REVIEW",
    ]);
    for (const run of runs) {
      expect(run.status, run.stage).toBe("SUCCEEDED");
      expect(run.idempotencyKey).toBe(
        `${project.id}:v1:${run.stage}`,
      );
      expect(run.output).not.toBeNull();
      expect(run.startedAt).not.toBeNull();
      expect(run.completedAt).not.toBeNull();
    }

    const after = await prisma.project.findUniqueOrThrow({
      where: { id: project.id },
    });
    expect(after.status).toBe("NEEDS_REVIEW");

    const plans = await prisma.roomPlan.findMany({
      where: { projectId: project.id },
      include: { items: true },
    });
    for (const plan of plans) {
      expect(plan.conceptTitle).toBeTruthy();
      expect(plan.items.length).toBeGreaterThan(0);
      // Every persisted item carries provider placement + rationale.
      for (const item of plan.items) {
        expect(item.rationale).toBeTruthy();
        expect(item.placement).toBeTruthy();
      }
    }
    // The STANDARD tier respects the user's budget.
    const standard = plans.find((p) => p.tier === "STANDARD");
    expect(standard?.totalCents ?? 0).toBeLessThanOrEqual(30_000);
  });

  it("duplicate generation requests execute exactly once (adversarial 14)", async () => {
    const project = await makeProcessingProject();
    const [first, second] = [
      await enqueueGeneration(project.id, 1),
      await enqueueGeneration(project.id, 1),
    ];
    expect(first.duplicate).toBe(false);
    // Inline mode: by the time the second enqueue runs, the first has
    // completed; the SUCCEEDED job is not re-armed here because both plans
    // and runs already exist for this version.
    expect(second).toBeDefined();

    const runs = await prisma.generationRun.groupBy({
      by: ["stage"],
      where: { projectId: project.id },
      _count: { _all: true },
    });
    for (const group of runs) {
      expect(group._count._all, group.stage).toBe(1);
    }
  });

  it("malformed provider output fails the stage and the project (adversarial 7)", async () => {
    const project = await makeProcessingProject();
    const brokenProvider: TextModelProvider = {
      ...mockTextProvider,
      name: "broken-mock",
      async generateDesignStrategy() {
        // Simulates a model returning unparseable/invalid JSON: the schema
        // parse inside the provider boundary throws.
        throw new Error("Provider returned malformed JSON");
      },
    };
    await expect(
      runGenerationPipeline(project.id, { provider: brokenProvider }),
    ).rejects.toThrow(/DESIGN_STRATEGY/);

    const after = await prisma.project.findUniqueOrThrow({
      where: { id: project.id },
    });
    expect(after.status).toBe("FAILED");
    const failedRun = await prisma.generationRun.findFirst({
      where: { projectId: project.id, stage: "DESIGN_STRATEGY" },
    });
    expect(failedRun?.status).toBe("FAILED");
    expect(failedRun?.error).toMatch(/malformed JSON/);

    // Earlier successful stages are preserved for recovery.
    const normalization = await prisma.generationRun.findFirst({
      where: { projectId: project.id, stage: "INPUT_NORMALIZATION" },
    });
    expect(normalization?.status).toBe("SUCCEEDED");
  });

  it("recovers from a failed stage without re-running succeeded ones", async () => {
    const project = await makeProcessingProject();
    let strategyCalls = 0;
    let normalizeCalls = 0;
    const flaky: TextModelProvider = {
      ...mockTextProvider,
      name: "flaky-mock",
      async normalizeRoomProfile(input) {
        normalizeCalls += 1;
        return mockTextProvider.normalizeRoomProfile(input);
      },
      async generateDesignStrategy(input) {
        strategyCalls += 1;
        if (strategyCalls === 1) throw new Error("transient failure");
        return mockTextProvider.generateDesignStrategy(input);
      },
    };

    await expect(
      runGenerationPipeline(project.id, { provider: flaky }),
    ).rejects.toThrow(/DESIGN_STRATEGY/);

    // Retry: back to PROCESSING (admin/system), run again.
    await prisma.project.update({
      where: { id: project.id },
      data: { status: "PROCESSING" },
    });
    const { planIds } = await runGenerationPipeline(project.id, {
      provider: flaky,
    });
    expect(planIds.length).toBeGreaterThan(0);
    expect(normalizeCalls).toBe(1); // reused, not re-run
    expect(strategyCalls).toBe(2);

    const strategyRun = await prisma.generationRun.findFirstOrThrow({
      where: { projectId: project.id, stage: "DESIGN_STRATEGY" },
    });
    expect(strategyRun.status).toBe("SUCCEEDED");
    expect(strategyRun.attemptCount).toBe(2);
  });

  it("drilling products cannot enter plans under NO_DRILLING regardless of provider (adversarial 6)", async () => {
    const project = await makeProcessingProject();
    await runGenerationPipeline(project.id);
    const items = await prisma.bundleItem.findMany({
      where: { plan: { projectId: project.id } },
      include: { product: true },
    });
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item.product.requiresDrilling, item.product.slug).toBe(false);
    }
  });
});

describe("visualization stage isolation (adversarial 13 and 18)", () => {
  it("renders a concept for the plans on the happy path", async () => {
    const sharp = (await import("sharp")).default;
    const { storageProvider } = await import("@/lib/storage");
    const project = await makeProcessingProject();
    // Give the snapshot image real bytes so the mock renderer can work.
    const snapshot = (
      await prisma.project.findUniqueOrThrow({ where: { id: project.id } })
    ).submittedSnapshot as { images: { objectKey: string }[] };
    const photo = await sharp({
      create: { width: 640, height: 480, channels: 3, background: "#cbb9a2" },
    })
      .jpeg()
      .toBuffer();
    await storageProvider().put(
      snapshot.images[0].objectKey,
      photo,
      "image/jpeg",
    );

    await runGenerationPipeline(project.id);

    const renderRun = await prisma.generationRun.findFirstOrThrow({
      where: { projectId: project.id, stage: "VISUALIZATION_RENDER" },
    });
    expect(renderRun.status).toBe("SUCCEEDED");
    const plan = await prisma.roomPlan.findFirstOrThrow({
      where: { projectId: project.id, tier: "STANDARD" },
    });
    expect(plan.visualizationStatus).toBe("SUCCEEDED");
    expect(plan.visualizationKey).toContain("/visualizations/");
    expect(plan.visualizationProvider).toBe("mock");
    // Original untouched.
    const original = await storageProvider().get(snapshot.images[0].objectKey);
    expect(original?.data.equals(photo)).toBe(true);
  });

  it("a timed-out render fails the stage but never the plan (13)", async () => {
    const project = await makeProcessingProject();
    const hangingProvider = {
      name: "mock" as const,
      generateConceptVisualization: () =>
        new Promise<never>(() => {
          /* never resolves */
        }),
    };
    const { planIds } = await runGenerationPipeline(project.id, {
      imageProvider: hangingProvider,
      renderTimeoutMs: 200,
    });

    expect(planIds.length).toBeGreaterThan(0);
    const after = await prisma.project.findUniqueOrThrow({
      where: { id: project.id },
    });
    expect(after.status).toBe("NEEDS_REVIEW"); // review proceeds
    const renderRun = await prisma.generationRun.findFirstOrThrow({
      where: { projectId: project.id, stage: "VISUALIZATION_RENDER" },
    });
    expect(renderRun.status).toBe("FAILED");
    expect(renderRun.error).toMatch(/timed out/);
    const plan = await prisma.roomPlan.findFirstOrThrow({
      where: { projectId: project.id, tier: "STANDARD" },
    });
    expect(plan.visualizationStatus).toBe("FAILED");
    expect(plan.totalCents).not.toBeNull(); // plan content fully intact
  });

  it("a failing render leaves the plan and review flow intact (18)", async () => {
    const project = await makeProcessingProject();
    const brokenProvider = {
      name: "mock" as const,
      generateConceptVisualization: async () => ({
        status: "FAILED" as const,
        error: "render backend exploded",
        retryable: true,
        provider: "mock",
        model: "x",
      }),
    };
    const { planIds } = await runGenerationPipeline(project.id, {
      imageProvider: brokenProvider,
    });
    expect(planIds.length).toBeGreaterThan(0);
    const after = await prisma.project.findUniqueOrThrow({
      where: { id: project.id },
    });
    expect(after.status).toBe("NEEDS_REVIEW");
    const items = await prisma.bundleItem.count({
      where: { plan: { projectId: project.id } },
    });
    expect(items).toBeGreaterThan(0);
  });
});
