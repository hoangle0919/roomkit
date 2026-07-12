import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { toCatalogProduct } from "@/lib/catalog/mapper";
import { SEED_PRODUCTS } from "@/lib/catalog/seed-products";
import { InvalidBundleError, persistPlan } from "@/lib/plans/persist";
import { buildBundle } from "@/lib/recommendation/bundle";
import type { ScoringContext } from "@/lib/recommendation/types";
import { productInputSchema } from "@/lib/schemas/product";

const ctx: ScoringContext = {
  budgetCents: 30_000,
  roomType: "DORM_ROOM",
  roomWidthCm: 300,
  roomLengthCm: 400,
  roomHeightCm: 250,
  restrictions: ["NO_DRILLING"],
  retainedFurniture: [],
  styles: ["JAPANDI"],
  colorPreferences: ["natural"],
  priorities: ["BETTER_LIGHTING", "VISUAL_WARMTH"],
};

async function seedCatalogAndProject() {
  for (const raw of SEED_PRODUCTS) {
    const product = productInputSchema.parse(raw);
    await prisma.product.upsert({
      where: { slug: product.slug },
      create: product,
      update: product,
    });
  }
  const user = await prisma.user.create({
    data: { authId: `auth_plan_${Date.now()}`, email: `plan-${Date.now()}@example.com` },
  });
  const project = await prisma.project.create({
    data: {
      ownerId: user.id,
      name: "Plan target",
      roomType: "DORM_ROOM",
      budgetCents: 30_000,
      status: "PROCESSING",
    },
  });
  return project;
}

beforeEach(async () => {
  await prisma.bundleItem.deleteMany();
  await prisma.roomPlan.deleteMany();
  await prisma.project.deleteMany();
  await prisma.user.deleteMany();
});

describe("persistPlan", () => {
  it("persists a validated bundle with price snapshots and alternatives", async () => {
    const project = await seedCatalogAndProject();
    const products = await prisma.product.findMany();
    const bundle = buildBundle(products.map(toCatalogProduct), ctx);
    expect(bundle.items.length).toBeGreaterThan(0);

    const plan = await persistPlan({
      projectId: project.id,
      projectVersion: 1,
      tier: "STANDARD",
      bundle,
      ctx,
      provider: "mock",
      promptVersion: "test",
    });

    expect(plan.planVersion).toBe(1);
    expect(plan.totalCents).toBe(bundle.totalCents);
    const items = await prisma.bundleItem.findMany({
      where: { planId: plan.id },
      orderBy: { sortOrder: "asc" },
    });
    expect(items).toHaveLength(bundle.items.length);
    for (const [index, item] of items.entries()) {
      expect(item.priceSnapshotCents).toBe(
        bundle.items[index].priceSnapshotCents,
      );
      expect(item.alternativeProductIds).toEqual(
        bundle.items[index].alternatives.map((a) => a.id),
      );
    }
  });

  it("catalog price changes never alter persisted snapshots (adversarial 17)", async () => {
    const project = await seedCatalogAndProject();
    const products = await prisma.product.findMany();
    const bundle = buildBundle(products.map(toCatalogProduct), ctx);
    const plan = await persistPlan({
      projectId: project.id,
      projectVersion: 1,
      tier: "STANDARD",
      bundle,
      ctx,
      provider: "mock",
    });

    const first = await prisma.bundleItem.findFirstOrThrow({
      where: { planId: plan.id },
    });
    const originalSnapshot = first.priceSnapshotCents;

    await prisma.product.update({
      where: { id: first.productId },
      data: { priceCents: originalSnapshot + 55_00 },
    });

    const after = await prisma.bundleItem.findUniqueOrThrow({
      where: { id: first.id },
    });
    const planAfter = await prisma.roomPlan.findUniqueOrThrow({
      where: { id: plan.id },
    });
    expect(after.priceSnapshotCents).toBe(originalSnapshot);
    expect(planAfter.totalCents).toBe(bundle.totalCents);
  });

  it("increments planVersion per project and tier", async () => {
    const project = await seedCatalogAndProject();
    const products = await prisma.product.findMany();
    const bundle = buildBundle(products.map(toCatalogProduct), ctx);

    const v1 = await persistPlan({
      projectId: project.id,
      projectVersion: 1,
      tier: "STANDARD",
      bundle,
      ctx,
      provider: "mock",
    });
    const v2 = await persistPlan({
      projectId: project.id,
      projectVersion: 1,
      tier: "STANDARD",
      bundle,
      ctx,
      provider: "mock",
    });
    const lower = await persistPlan({
      projectId: project.id,
      projectVersion: 1,
      tier: "LOWER_BUDGET",
      bundle,
      ctx,
      provider: "mock",
    });
    expect(v1.planVersion).toBe(1);
    expect(v2.planVersion).toBe(2);
    expect(lower.planVersion).toBe(1);
  });

  it("refuses to persist an invalid bundle", async () => {
    const project = await seedCatalogAndProject();
    const products = await prisma.product.findMany();
    const bundle = buildBundle(products.map(toCatalogProduct), ctx);
    const corrupted = { ...bundle, totalCents: bundle.totalCents + 999 };
    await expect(
      persistPlan({
        projectId: project.id,
        projectVersion: 1,
        tier: "STANDARD",
        bundle: corrupted,
        ctx,
        provider: "mock",
      }),
    ).rejects.toThrow(InvalidBundleError);
  });
});
