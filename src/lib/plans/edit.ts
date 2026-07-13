// Plan editing: swaps and already-owned toggles on published plans.
//
// Swaps are copy-on-write: the existing plan version stays untouched
// (historical published versions remain stable) and a new plan version is
// created with the swap applied — after the deterministic engine revalidates
// the whole bundle against the project's immutable snapshot context. The
// incoming product is snapshotted at its *current* catalog price; existing
// items keep their original snapshots. Installation steps that referenced
// the outgoing product are regenerated so the guide never points at a
// removed product.

import { prisma } from "@/lib/db";
import type {
  Prisma,
  Product,
  RoomPlan,
  BundleItem,
} from "@/generated/prisma/client";
import { toCatalogProduct } from "@/lib/catalog/mapper";
import { log } from "@/lib/log";
import { validateBundle } from "@/lib/recommendation/bundle";
import { evaluateProductEligibility } from "@/lib/recommendation/eligibility";
import type {
  CatalogProduct,
  ProposedBundle,
  ScoringContext,
} from "@/lib/recommendation/types";
import type { InstallationPlan } from "@/lib/schemas/ai";
import { placementFor, stepForProduct } from "./guide";

type PlanWithItems = RoomPlan & { items: (BundleItem & { product: Product })[] };

export type EditResult =
  | { ok: true; planId: string }
  | { ok: false; error: string };

interface SnapshotIntake {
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
    retainedFurniture: { label: string; slot?: string }[];
  };
}

export function contextFromSnapshot(
  snapshot: unknown,
  tierBudgetCents: number,
): ScoringContext {
  const { intake } = snapshot as SnapshotIntake;
  return {
    budgetCents: tierBudgetCents,
    roomType: intake.roomType,
    roomWidthCm: intake.roomWidthCm,
    roomLengthCm: intake.roomLengthCm,
    roomHeightCm: intake.roomHeightCm,
    restrictions: intake.restrictions,
    retainedFurniture: intake.retainedFurniture,
    styles: intake.styles,
    colorPreferences: intake.colorPreferences,
    priorities: intake.priorities,
  };
}

function bundleFromRows(
  items: (BundleItem & { product: Product })[],
  budgetCents: number,
  swap?: { outProductId: string; inProduct: CatalogProduct },
): ProposedBundle {
  const mapped = items.map((item) => {
    const swappingThis = swap && item.productId === swap.outProductId;
    const product = swappingThis
      ? swap.inProduct
      : toCatalogProduct(item.product);
    return {
      product,
      role: item.role,
      quantity: item.quantity,
      priceSnapshotCents: swappingThis
        ? swap.inProduct.priceCents
        : item.priceSnapshotCents,
      alreadyOwned: item.alreadyOwned,
      alternatives: [] as CatalogProduct[],
      servesPriority: null,
    };
  });
  const totalCents = mapped.reduce(
    (acc, item) =>
      acc + (item.alreadyOwned ? 0 : item.priceSnapshotCents * item.quantity),
    0,
  );
  return {
    items: mapped,
    totalCents,
    remainingBudgetCents: budgetCents - totalCents,
  };
}

// Rewrites installation steps after a swap: steps referencing the outgoing
// product are replaced with a deterministic step for the incoming product.
function syncInstallation(
  content: Prisma.JsonValue,
  outProductId: string,
  inProduct: CatalogProduct,
): Prisma.InputJsonValue {
  const parsed = (content ?? {}) as Record<string, unknown>;
  const installation = parsed.installation as InstallationPlan | undefined;
  if (!installation?.steps) return parsed as Prisma.InputJsonValue;

  const steps = installation.steps.map((step) =>
    step.productIds.includes(outProductId)
      ? { ...stepForProduct(inProduct, step.order) }
      : step,
  );
  return {
    ...parsed,
    installation: {
      ...installation,
      steps,
      totalEstimatedMinutes: steps.reduce(
        (acc, s) => acc + (s.estimatedMinutes ?? 0),
        0,
      ),
    },
  } as Prisma.InputJsonValue;
}

async function loadPlan(planId: string): Promise<PlanWithItems | null> {
  return prisma.roomPlan.findUnique({
    where: { id: planId },
    include: {
      items: { include: { product: true }, orderBy: { sortOrder: "asc" } },
    },
  });
}

export async function swapProductInPlan(options: {
  planId: string;
  outProductId: string;
  inProductId: string;
}): Promise<EditResult> {
  const plan = await loadPlan(options.planId);
  if (!plan) return { ok: false, error: "Plan not found." };
  if (plan.status === "SUPERSEDED" || plan.status === "REJECTED") {
    return { ok: false, error: "This plan version is no longer editable." };
  }

  const project = await prisma.project.findUnique({
    where: { id: plan.projectId },
    select: { submittedSnapshot: true },
  });
  if (!project?.submittedSnapshot) {
    return { ok: false, error: "Project snapshot missing." };
  }

  const outgoing = plan.items.find((i) => i.productId === options.outProductId);
  if (!outgoing) {
    return { ok: false, error: "That product is not in this plan." };
  }

  const incomingRow = await prisma.product.findUnique({
    where: { id: options.inProductId },
  });
  if (!incomingRow) return { ok: false, error: "Replacement product not found." };
  const incoming = toCatalogProduct(incomingRow);

  const tierBudget =
    ((plan.content as Record<string, unknown> | null)?.tierBudgetCents as
      | number
      | undefined) ?? contextBudgetFallback(project.submittedSnapshot);
  const ctx = contextFromSnapshot(project.submittedSnapshot, tierBudget);

  // Hard gates on the incoming product itself (availability, restrictions,
  // size, retained furniture) — explicit reasons for the UI.
  const eligibility = evaluateProductEligibility(incoming, ctx);
  if (!eligibility.eligible) {
    return {
      ok: false,
      error: `That swap isn't possible: ${eligibility.reasons
        .map((r) => r.message)
        .join(" ")}`,
    };
  }

  // Full-bundle revalidation with the swap applied.
  const nextBundle = bundleFromRows(plan.items, ctx.budgetCents, {
    outProductId: options.outProductId,
    inProduct: incoming,
  });
  const validation = validateBundle(nextBundle, ctx);
  if (!validation.valid) {
    return {
      ok: false,
      error: `That swap isn't possible: ${validation.violations
        .map((v) => v.message)
        .join(" ")}`,
    };
  }

  // Copy-on-write: new plan version, old version untouched and SUPERSEDED.
  const newPlan = await prisma.$transaction(async (tx) => {
    const latest = await tx.roomPlan.findFirstOrThrow({
      where: { projectId: plan.projectId, tier: plan.tier },
      orderBy: { planVersion: "desc" },
      select: { planVersion: true },
    });
    const created = await tx.roomPlan.create({
      data: {
        projectId: plan.projectId,
        tier: plan.tier,
        status: plan.status === "PUBLISHED" ? "PUBLISHED" : plan.status,
        projectVersion: plan.projectVersion,
        planVersion: latest.planVersion + 1,
        conceptTitle: plan.conceptTitle,
        summary: plan.summary,
        content: syncInstallation(
          plan.content,
          options.outProductId,
          incoming,
        ),
        totalCents: nextBundle.totalCents,
        remainingBudgetCents: nextBundle.remainingBudgetCents,
        provider: plan.provider,
        model: plan.model,
        promptVersion: plan.promptVersion,
        visualizationKey: plan.visualizationKey,
        visualizationStatus: plan.visualizationStatus,
        visualizationProvider: plan.visualizationProvider,
        visualizationModel: plan.visualizationModel,
        visualizationPromptVersion: plan.visualizationPromptVersion,
        publishedAt: plan.status === "PUBLISHED" ? new Date() : null,
        items: {
          create: plan.items.map((item, index) => {
            const swapping = item.productId === options.outProductId;
            return {
              productId: swapping ? incoming.id : item.productId,
              role: item.role,
              quantity: item.quantity,
              priceSnapshotCents: swapping
                ? incoming.priceCents
                : item.priceSnapshotCents,
              alreadyOwned: item.alreadyOwned,
              placement: swapping
                ? placementFor(incoming.category, incoming.name)
                : item.placement,
              rationale: swapping
                ? `Swapped in by you as a replacement for ${outgoing.product.name}.`
                : item.rationale,
              alternativeGroup: item.alternativeGroup,
              alternativeProductIds: swapping
                ? [
                    item.productId,
                    ...(item.alternativeProductIds as string[]).filter(
                      (id) => id !== incoming.id,
                    ),
                  ].slice(0, 2)
                : (item.alternativeProductIds as Prisma.InputJsonValue),
              sortOrder: index,
            };
          }),
        },
      },
    });
    await tx.roomPlan.update({
      where: { id: plan.id },
      data: { status: "SUPERSEDED" },
    });
    return created;
  });

  log.info("plan.swapped", {
    planId: plan.id,
    newPlanId: newPlan.id,
    out: options.outProductId,
    in: options.inProductId,
  });
  return { ok: true, planId: newPlan.id };
}

function contextBudgetFallback(snapshot: unknown): number {
  return (snapshot as SnapshotIntake).intake.budgetCents;
}

// Marking an item as already owned only affects totals (never the price
// snapshots or item set), so it mutates in place.
export async function setAlreadyOwned(options: {
  planId: string;
  productId: string;
  alreadyOwned: boolean;
}): Promise<EditResult> {
  const plan = await loadPlan(options.planId);
  if (!plan) return { ok: false, error: "Plan not found." };

  const updated = await prisma.bundleItem.updateMany({
    where: { planId: plan.id, productId: options.productId },
    data: { alreadyOwned: options.alreadyOwned },
  });
  if (updated.count === 0) {
    return { ok: false, error: "That product is not in this plan." };
  }

  const items = await prisma.bundleItem.findMany({
    where: { planId: plan.id },
  });
  const totalCents = items.reduce(
    (acc, item) =>
      acc + (item.alreadyOwned ? 0 : item.priceSnapshotCents * item.quantity),
    0,
  );
  const project = await prisma.project.findUnique({
    where: { id: plan.projectId },
    select: { submittedSnapshot: true },
  });
  const tierBudget =
    ((plan.content as Record<string, unknown> | null)?.tierBudgetCents as
      | number
      | undefined) ??
    (project?.submittedSnapshot
      ? contextBudgetFallback(project.submittedSnapshot)
      : totalCents);

  await prisma.roomPlan.update({
    where: { id: plan.id },
    data: { totalCents, remainingBudgetCents: tierBudget - totalCents },
  });
  return { ok: true, planId: plan.id };
}

// Live swap options for an item: the recorded alternatives plus current
// same-category products, all filtered through the eligibility engine.
export async function swapOptionsForItem(
  plan: PlanWithItems,
  item: BundleItem & { product: Product },
  ctx: ScoringContext,
): Promise<CatalogProduct[]> {
  const recordedIds = (item.alternativeProductIds as string[]) ?? [];
  const candidates = await prisma.product.findMany({
    where: {
      active: true,
      id: { not: item.productId },
      OR: [{ id: { in: recordedIds } }, { category: item.product.category }],
    },
    take: 12,
  });
  const inPlan = new Set(plan.items.map((i) => i.productId));
  return candidates
    .map(toCatalogProduct)
    .filter(
      (candidate) =>
        !inPlan.has(candidate.id) &&
        evaluateProductEligibility(candidate, ctx).eligible,
    )
    .slice(0, 6);
}
