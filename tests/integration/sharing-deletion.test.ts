import { beforeEach, describe, expect, it } from "vitest";
import sharp from "sharp";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { SEED_PRODUCTS } from "@/lib/catalog/seed-products";
import { deleteAccountDeep, deleteProjectDeep } from "@/lib/deletion";
import { runGenerationPipeline } from "@/lib/pipeline/run";
import { buildSubmissionSnapshot } from "@/lib/projects/submission";
import { productInputSchema } from "@/lib/schemas/product";
import {
  createShareLink,
  resolveShareToken,
  revokeShareLinks,
} from "@/lib/share";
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

async function approvedProject() {
  const user = await prisma.user.create({
    data: {
      authId: `auth_share_${Date.now()}_${Math.random()}`,
      email: `share-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`,
    },
  });
  const project = await prisma.project.create({
    data: {
      ownerId: user.id,
      name: "Share target",
      roomType: "DORM_ROOM",
      budgetCents: 30_000,
      roomWidthCm: 300,
      roomLengthCm: 400,
      roomHeightCm: 250,
      styles: ["JAPANDI"],
      priorities: ["BETTER_LIGHTING", "VISUAL_WARMTH"],
      restrictions: ["NO_DRILLING"],
      notes: "SECRET-NOTE landlord is strict",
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
  await prisma.project.update({
    where: { id: project.id },
    data: { status: "APPROVED" },
  });
  await prisma.roomPlan.updateMany({
    where: { projectId: project.id, status: "DRAFT" },
    data: { status: "PUBLISHED", publishedAt: new Date() },
  });
  return { user, project, objectKey };
}

beforeEach(async () => {
  await prisma.shareLink.deleteMany();
  await prisma.feedback.deleteMany();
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

describe("public share serializer (adversarial 20)", () => {
  it("resolves an active token to the allowlisted plan only", async () => {
    const { user, project, objectKey } = await approvedProject();
    const { token } = await createShareLink(project.id);
    const publicPlan = await resolveShareToken(token);
    expect(publicPlan).not.toBeNull();
    expect(publicPlan!.items.length).toBeGreaterThan(0);
    expect(publicPlan!.conceptTitle).toBeTruthy();

    // The serialized output must not carry private data — not the storage
    // keys, not the owner's email, not the intake notes, not image ids.
    const serialized = JSON.stringify(publicPlan);
    expect(serialized).not.toContain(objectKey);
    expect(serialized).not.toContain("original.jpg");
    expect(serialized).not.toContain(user.email);
    expect(serialized).not.toContain("SECRET-NOTE");
    const image = await prisma.projectImage.findFirstOrThrow({
      where: { projectId: project.id },
    });
    expect(serialized).not.toContain(image.id);
    // Concept visualization is exposed only as a plan id for signed minting.
    expect(publicPlan!.visualizationPlanId).toBeTruthy();
    expect(serialized).not.toContain("/visualizations/");
  });

  it("rejects revoked tokens (adversarial 11) and bad tokens", async () => {
    const { project } = await approvedProject();
    const { token } = await createShareLink(project.id);
    expect(await resolveShareToken(token)).not.toBeNull();

    await revokeShareLinks(project.id);
    expect(await resolveShareToken(token)).toBeNull();
    expect(await resolveShareToken("not-a-real-token")).toBeNull();
  });

  it("stores only the token hash", async () => {
    const { project } = await approvedProject();
    const { token } = await createShareLink(project.id);
    const row = await prisma.shareLink.findFirstOrThrow({
      where: { projectId: project.id },
    });
    expect(row.tokenHash).not.toContain(token);
    expect(row.tokenHash).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe("deletion with storage cleanup (adversarial 12)", () => {
  it("project deletion removes every storage object and all rows", async () => {
    const { project, objectKey } = await approvedProject();
    const plan = await prisma.roomPlan.findFirstOrThrow({
      where: { projectId: project.id, visualizationKey: { not: null } },
    });
    const vizKey = plan.visualizationKey!;
    expect(await storageProvider().get(objectKey)).not.toBeNull();
    expect(await storageProvider().get(vizKey)).not.toBeNull();

    await deleteProjectDeep(project.id);

    // Bytes actually gone — not just rows.
    expect(await storageProvider().get(objectKey)).toBeNull();
    expect(await storageProvider().get(vizKey)).toBeNull();
    expect(
      await prisma.project.findUnique({ where: { id: project.id } }),
    ).toBeNull();
    expect(
      await prisma.roomPlan.count({ where: { projectId: project.id } }),
    ).toBe(0);
    expect(
      await prisma.projectImage.count({ where: { projectId: project.id } }),
    ).toBe(0);
    expect(
      await prisma.generationRun.count({ where: { projectId: project.id } }),
    ).toBe(0);
  });

  it("account deletion removes projects, storage, credentials, and the user", async () => {
    const { user, project, objectKey } = await approvedProject();
    // Local auth credential row (authId === credential id).
    await prisma.authCredential.create({
      data: {
        id: user.authId,
        email: user.email,
        passwordHash: "scrypt:aa:bb",
      },
    });

    await deleteAccountDeep(user.id);

    expect(await storageProvider().get(objectKey)).toBeNull();
    expect(
      await prisma.project.findUnique({ where: { id: project.id } }),
    ).toBeNull();
    expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull();
    expect(
      await prisma.authCredential.findUnique({ where: { id: user.authId } }),
    ).toBeNull();
  });
});
