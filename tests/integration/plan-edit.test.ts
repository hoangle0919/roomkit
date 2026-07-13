import { beforeEach, describe, expect, it } from "vitest";
import sharp from "sharp";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { SEED_PRODUCTS } from "@/lib/catalog/seed-products";
import { setAlreadyOwned, swapProductInPlan } from "@/lib/plans/edit";
import { runGenerationPipeline } from "@/lib/pipeline/run";
import { buildSubmissionSnapshot } from "@/lib/projects/submission";
import { productInputSchema } from "@/lib/schemas/product";
import type { InstallationPlan } from "@/lib/schemas/ai";
import { storageProvider } from "@/lib/storage";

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

async function generateApprovedPlan() {
  const user = await prisma.user.create({
    data: {
      authId: `auth_edit_${Date.now()}_${Math.random()}`,
      email: `edit-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`,
    },
  });
  const project = await prisma.project.create({
    data: {
      ownerId: user.id,
      name: "Edit target",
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
  const photo = await sharp({
    create: { width: 640, height: 480, channels: 3, background: "#cbb9a2" },
  })
    .jpeg()
    .toBuffer();
  await storageProvider().put(objectKey, photo, "image/jpeg");

  const snapshot = await buildSubmissionSnapshot(project, 1);
  await prisma.project.update({
    where: { id: project.id },
    data: {
      status: "PROCESSING",
      submittedSnapshot: snapshot as Prisma.InputJsonValue,
      submittedAt: new Date(),
    },
  });
  await runGenerationPipeline(project.id);
  // Approve → publish (mirrors the admin action).
  await prisma.project.update({
    where: { id: project.id },
    data: { status: "APPROVED" },
  });
  await prisma.roomPlan.updateMany({
    where: { projectId: project.id, status: "DRAFT" },
    data: { status: "PUBLISHED", publishedAt: new Date() },
  });
  const plan = await prisma.roomPlan.findFirstOrThrow({
    where: { projectId: project.id, tier: "STANDARD" },
    include: { items: { include: { product: true } } },
  });
  return { project, plan };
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

describe("plan swaps", () => {
  it("swap creates a new plan version and leaves the published version stable (adversarial 17)", async () => {
    const { plan } = await generateApprovedPlan();
    const lighting = plan.items.find(
      (i) => i.product.category === "LIGHTING",
    )!;
    const replacement = await prisma.product.findFirstOrThrow({
      where: {
        category: "LIGHTING",
        id: { not: lighting.productId },
        requiresDrilling: false,
        isFloorLamp: false,
        stockStatus: "IN_STOCK",
      },
    });

    // Catalog price of the replacement changes AFTER publish, BEFORE swap:
    // the swap must snapshot the new current price for the incoming item
    // while old versions stay untouched.
    const originalTotal = plan.totalCents;
    await prisma.product.update({
      where: { id: replacement.id },
      data: { priceCents: replacement.priceCents + 1_00 },
    });

    const result = await swapProductInPlan({
      planId: plan.id,
      outProductId: lighting.productId,
      inProductId: replacement.id,
    });
    expect(result.ok, JSON.stringify(result)).toBe(true);
    if (!result.ok) return;

    // Old version: untouched items, SUPERSEDED status, same totals.
    const oldPlan = await prisma.roomPlan.findUniqueOrThrow({
      where: { id: plan.id },
      include: { items: true },
    });
    expect(oldPlan.status).toBe("SUPERSEDED");
    expect(oldPlan.totalCents).toBe(originalTotal);
    expect(
      oldPlan.items.find((i) => i.productId === lighting.productId),
    ).toBeDefined();

    // New version: swap applied at the current catalog price, totals correct.
    const newPlan = await prisma.roomPlan.findUniqueOrThrow({
      where: { id: result.planId },
      include: { items: true },
    });
    expect(newPlan.planVersion).toBe(plan.planVersion + 1);
    expect(newPlan.status).toBe("PUBLISHED");
    const swapped = newPlan.items.find((i) => i.productId === replacement.id);
    expect(swapped?.priceSnapshotCents).toBe(replacement.priceCents + 1_00);
    const expectedTotal = newPlan.items.reduce(
      (acc, i) => acc + (i.alreadyOwned ? 0 : i.priceSnapshotCents * i.quantity),
      0,
    );
    expect(newPlan.totalCents).toBe(expectedTotal);
  });

  it("rejects swaps to oversized products (adversarial 9)", async () => {
    const { plan } = await generateApprovedPlan();
    const anyItem = plan.items[0];
    const oversized = await prisma.product.create({
      data: {
        slug: `giant-wardrobe-${Date.now()}`,
        name: "Giant Wardrobe",
        category: "FURNITURE",
        installationType: "FREESTANDING",
        priceCents: 9_000,
        widthCm: 500,
        depthCm: 500,
        heightCm: 260,
        merchant: "Test",
        productUrl: "https://www.test.example/giant",
      },
    });
    const result = await swapProductInPlan({
      planId: plan.id,
      outProductId: anyItem.productId,
      inProductId: oversized.id,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/does not fit|exceeds/i);
  });

  it("rejects swaps to unavailable products (adversarial 10)", async () => {
    const { plan } = await generateApprovedPlan();
    const outOfStock = await prisma.product.findFirstOrThrow({
      where: { stockStatus: "OUT_OF_STOCK" },
    });
    const result = await swapProductInPlan({
      planId: plan.id,
      outProductId: plan.items[0].productId,
      inProductId: outOfStock.id,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/out of stock|discontinued/i);
  });

  it("rejects swaps violating restrictions", async () => {
    const { plan } = await generateApprovedPlan();
    const drilling = await prisma.product.findFirstOrThrow({
      where: { requiresDrilling: true, stockStatus: "IN_STOCK" },
    });
    const result = await swapProductInPlan({
      planId: plan.id,
      outProductId: plan.items[0].productId,
      inProductId: drilling.id,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/drilling/i);
  });

  it("keeps the installation guide synchronized after a swap (adversarial 15)", async () => {
    const { plan } = await generateApprovedPlan();
    const lighting = plan.items.find(
      (i) => i.product.category === "LIGHTING",
    )!;
    const replacement = await prisma.product.findFirstOrThrow({
      where: {
        category: "LIGHTING",
        id: { not: lighting.productId },
        requiresDrilling: false,
        isFloorLamp: false,
        stockStatus: "IN_STOCK",
      },
    });
    const result = await swapProductInPlan({
      planId: plan.id,
      outProductId: lighting.productId,
      inProductId: replacement.id,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const newPlan = await prisma.roomPlan.findUniqueOrThrow({
      where: { id: result.planId },
    });
    const installation = (
      newPlan.content as { installation: InstallationPlan }
    ).installation;
    const referenced = installation.steps.flatMap((s) => s.productIds);
    expect(referenced).not.toContain(lighting.productId);
    expect(referenced).toContain(replacement.id);
    // Step ordering intact.
    expect(installation.steps.map((s) => s.order)).toEqual(
      [...installation.steps.map((s) => s.order)].sort((a, b) => a - b),
    );
  });
});

describe("already-owned toggle", () => {
  it("excludes owned items from totals and restores them on untoggle", async () => {
    const { plan } = await generateApprovedPlan();
    const item = plan.items[0];
    const before = plan.totalCents ?? 0;

    const marked = await setAlreadyOwned({
      planId: plan.id,
      productId: item.productId,
      alreadyOwned: true,
    });
    expect(marked.ok).toBe(true);
    let updated = await prisma.roomPlan.findUniqueOrThrow({
      where: { id: plan.id },
    });
    expect(updated.totalCents).toBe(
      before - item.priceSnapshotCents * item.quantity,
    );

    await setAlreadyOwned({
      planId: plan.id,
      productId: item.productId,
      alreadyOwned: false,
    });
    updated = await prisma.roomPlan.findUniqueOrThrow({
      where: { id: plan.id },
    });
    expect(updated.totalCents).toBe(before);
    // Price snapshots never changed.
    const items = await prisma.bundleItem.findMany({
      where: { planId: plan.id },
    });
    expect(items.find((i) => i.productId === item.productId)?.priceSnapshotCents).toBe(
      item.priceSnapshotCents,
    );
  });
});
