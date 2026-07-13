// Public sharing. Projects are private by default; sharing is an explicit,
// revocable opt-in. Tokens are 256-bit random values stored only as SHA-256
// hashes — the raw link is shown once. The public serializer is an
// allowlist: approved plan fields and the concept visualization only.
// Original room photos, notes, budget, and account data are structurally
// excluded (adversarial test 20).

import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import type { PlanTier } from "@/lib/domain/enums";
import type { InstallationPlan } from "@/lib/schemas/ai";

export function hashShareToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createShareLink(
  projectId: string,
): Promise<{ token: string }> {
  const token = randomBytes(32).toString("base64url");
  await prisma.shareLink.create({
    data: { projectId, tokenHash: hashShareToken(token) },
  });
  return { token };
}

export async function revokeShareLinks(projectId: string): Promise<number> {
  const result = await prisma.shareLink.updateMany({
    where: { projectId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

export async function activeShareLink(projectId: string) {
  return prisma.shareLink.findFirst({
    where: { projectId, revokedAt: null },
    orderBy: { createdAt: "desc" },
  });
}

// The complete shape the public page may render. Everything else about the
// project does not exist as far as a share viewer is concerned.
export interface PublicPlan {
  conceptTitle: string;
  summary: string;
  tier: PlanTier;
  colorPalette: { name: string; hex: string; role: string }[];
  lightingPlan: string | null;
  layoutPlan: string | null;
  warnings: string[];
  totalCents: number;
  items: {
    name: string;
    category: string;
    priceCents: number;
    quantity: number;
    role: string;
    placement: string | null;
    merchant: string;
    productId: string;
  }[];
  installation: InstallationPlan | null;
  // Plan id for minting a short-lived signed concept-image URL at render
  // time — never a storage key, never an original photo.
  visualizationPlanId: string | null;
}

export async function resolveShareToken(
  token: string,
): Promise<PublicPlan | null> {
  const link = await prisma.shareLink.findUnique({
    where: { tokenHash: hashShareToken(token) },
    include: {
      project: {
        select: { id: true, status: true, deletedAt: true, version: true },
      },
    },
  });
  if (!link || link.revokedAt || link.project.deletedAt) return null;
  if (
    link.project.status !== "APPROVED" &&
    link.project.status !== "DELIVERED"
  ) {
    return null;
  }

  const plan = await prisma.roomPlan.findFirst({
    where: {
      projectId: link.project.id,
      projectVersion: link.project.version,
      tier: "STANDARD",
      status: "PUBLISHED",
    },
    orderBy: { planVersion: "desc" },
    include: {
      items: { include: { product: true }, orderBy: { sortOrder: "asc" } },
    },
  });
  if (!plan) return null;

  await prisma.shareLink.update({
    where: { id: link.id },
    data: { viewCount: { increment: 1 } },
  });

  const content = (plan.content ?? {}) as {
    colorPalette?: { name: string; hex: string; role: string }[];
    lightingPlan?: string;
    layoutPlan?: string;
    warnings?: string[];
    installation?: InstallationPlan;
  };

  // Allowlist construction — never spread plan/project/product objects here.
  return {
    conceptTitle: plan.conceptTitle ?? "Room plan",
    summary: plan.summary ?? "",
    tier: plan.tier,
    colorPalette: content.colorPalette ?? [],
    lightingPlan: content.lightingPlan ?? null,
    layoutPlan: content.layoutPlan ?? null,
    warnings: content.warnings ?? [],
    totalCents: plan.totalCents ?? 0,
    items: plan.items.map((item) => ({
      name: item.product.name,
      category: item.product.category,
      priceCents: item.priceSnapshotCents,
      quantity: item.quantity,
      role: item.role,
      placement: item.placement,
      merchant: item.product.merchant,
      productId: item.productId,
    })),
    installation: content.installation ?? null,
    visualizationPlanId:
      plan.visualizationStatus === "SUCCEEDED" ? plan.id : null,
  };
}
