// Plan persistence: turns a validated ProposedBundle into RoomPlan +
// BundleItem rows. Prices are snapshotted at write time; published versions
// are immutable by policy (enforced where plans are mutated, and verified
// by integration tests — catalog price changes never touch existing rows).

import { prisma } from "@/lib/db";
import type { Prisma, RoomPlan } from "@/generated/prisma/client";
import type { PlanTier } from "@/lib/domain/enums";
import { validateBundle } from "@/lib/recommendation/bundle";
import type {
  ProposedBundle,
  ScoringContext,
} from "@/lib/recommendation/types";

export class InvalidBundleError extends Error {
  constructor(public readonly violations: string[]) {
    super(`Refusing to persist an invalid bundle: ${violations.join("; ")}`);
    this.name = "InvalidBundleError";
  }
}

export async function persistPlan(options: {
  projectId: string;
  projectVersion: number;
  tier: PlanTier;
  bundle: ProposedBundle;
  // The context the bundle was built against (tier budget included).
  ctx: ScoringContext;
  provider: string;
  model?: string;
  promptVersion?: string;
  content?: Prisma.InputJsonValue;
}): Promise<RoomPlan> {
  const { projectId, projectVersion, tier, bundle, ctx } = options;

  // Deterministic validation is non-negotiable at the persistence boundary.
  const validation = validateBundle(bundle, ctx);
  if (!validation.valid) {
    throw new InvalidBundleError(validation.violations.map((v) => v.message));
  }

  return prisma.$transaction(async (tx) => {
    const latest = await tx.roomPlan.findFirst({
      where: { projectId, tier },
      orderBy: { planVersion: "desc" },
      select: { planVersion: true },
    });
    const planVersion = (latest?.planVersion ?? 0) + 1;

    return tx.roomPlan.create({
      data: {
        projectId,
        tier,
        status: "DRAFT",
        projectVersion,
        planVersion,
        totalCents: bundle.totalCents,
        remainingBudgetCents: bundle.remainingBudgetCents,
        provider: options.provider,
        model: options.model,
        promptVersion: options.promptVersion,
        content: options.content,
        items: {
          create: bundle.items.map((item, index) => ({
            productId: item.product.id,
            role: item.role,
            quantity: item.quantity,
            priceSnapshotCents: item.priceSnapshotCents,
            alternativeGroup: item.servesPriority ?? null,
            alternativeProductIds: item.alternatives.map((a) => a.id),
            sortOrder: index,
          })),
        },
      },
      include: { items: true },
    });
  });
}
