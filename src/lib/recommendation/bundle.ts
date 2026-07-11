// Deterministic bundle construction and validation.
//
// Construction is a greedy, reproducible allocation: essential slots derived
// from the user's priorities are filled first with the highest-ranked
// eligible product per category, then optional slots while budget remains.
// Validation re-checks every hard constraint and is run again after every
// swap and before any plan is published — an invalid bundle can never be
// presented as valid regardless of what an AI provider proposed.

import { PRIORITY_CATEGORY_MAP } from "@/lib/domain/enums";
import type { Priority, ProductCategory } from "@/lib/domain/enums";
import { evaluateProductEligibility } from "./eligibility";
import { rankProducts } from "./scoring";
import type {
  BundleValidationResult,
  BundleViolation,
  CatalogProduct,
  ProposedBundle,
  ProposedBundleItem,
  ScoringContext,
  ScoringWeights,
} from "./types";
import {
  DEFAULT_SCORING_WEIGHTS,
  LIMITED_OUTLETS_BUNDLE_MAX,
} from "./types";

const MAX_ALTERNATIVES_PER_ITEM = 2;

interface Slot {
  category: ProductCategory;
  role: "ESSENTIAL" | "OPTIONAL";
  servesPriority: Priority;
}

// Priorities produce slots in user-priority order; duplicate categories keep
// their strongest role and earliest priority.
export function deriveSlots(priorities: Priority[]): Slot[] {
  const slots = new Map<ProductCategory, Slot>();
  for (const priority of priorities) {
    const mapping = PRIORITY_CATEGORY_MAP[priority];
    for (const category of mapping.essential) {
      const existing = slots.get(category);
      if (!existing || existing.role === "OPTIONAL") {
        slots.set(category, { category, role: "ESSENTIAL", servesPriority: priority });
      }
    }
    for (const category of mapping.optional) {
      if (!slots.has(category)) {
        slots.set(category, { category, role: "OPTIONAL", servesPriority: priority });
      }
    }
  }
  return [...slots.values()].sort((a, b) =>
    a.role === b.role ? 0 : a.role === "ESSENTIAL" ? -1 : 1,
  );
}

export function buildBundle(
  catalog: CatalogProduct[],
  ctx: ScoringContext,
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS,
): ProposedBundle {
  const slots = deriveSlots(ctx.priorities);
  const ranked = rankProducts(
    catalog.filter(
      (p) => evaluateProductEligibility(p, ctx).eligible,
    ),
    ctx,
    weights,
  );

  const items: ProposedBundleItem[] = [];
  const usedProductIds = new Set<string>();
  let spentCents = 0;
  let outletsUsed = 0;
  const limitedOutlets = ctx.restrictions.includes("LIMITED_OUTLETS");

  for (const slot of slots) {
    const remaining = ctx.budgetCents - spentCents;
    if (remaining <= 0) break;

    const candidates = ranked.filter(
      ({ product }) =>
        product.category === slot.category &&
        !usedProductIds.has(product.id) &&
        evaluateProductEligibility(product, ctx, {
          remainingBudgetCents: remaining,
        }).eligible &&
        (!limitedOutlets ||
          outletsUsed + product.outletsRequired <= LIMITED_OUTLETS_BUNDLE_MAX),
    );
    if (candidates.length === 0) continue;

    const [chosen, ...rest] = candidates;
    usedProductIds.add(chosen.product.id);
    spentCents += chosen.product.priceCents;
    outletsUsed += chosen.product.outletsRequired;

    items.push({
      product: chosen.product,
      role: slot.role,
      quantity: 1,
      priceSnapshotCents: chosen.product.priceCents,
      alternatives: rest
        .slice(0, MAX_ALTERNATIVES_PER_ITEM)
        .map((c) => c.product),
      servesPriority: slot.servesPriority,
    });
  }

  return {
    items,
    totalCents: computeBundleTotal(items),
    remainingBudgetCents: ctx.budgetCents - spentCents,
  };
}

// Items the user marked as already owned stay in the plan but cost nothing.
export function computeBundleTotal(
  items: {
    priceSnapshotCents: number;
    quantity: number;
    alreadyOwned?: boolean;
  }[],
): number {
  return items.reduce(
    (acc, item) =>
      acc +
      (item.alreadyOwned ? 0 : item.priceSnapshotCents * item.quantity),
    0,
  );
}

export function validateBundle(
  bundle: ProposedBundle,
  ctx: ScoringContext,
): BundleValidationResult {
  const violations: BundleViolation[] = [];

  for (const item of bundle.items) {
    if (!Number.isInteger(item.quantity) || item.quantity < 1) {
      violations.push({
        code: "BAD_QUANTITY",
        message: `Quantity ${item.quantity} is invalid for ${item.product.name}.`,
        productId: item.product.id,
      });
    }
    const result = evaluateProductEligibility(item.product, ctx);
    if (!result.eligible) {
      violations.push({
        code: "INELIGIBLE_ITEM",
        message: `${item.product.name} is no longer eligible: ${result.reasons
          .map((r) => r.code)
          .join(", ")}.`,
        productId: item.product.id,
      });
    }
  }

  const computedTotal = computeBundleTotal(bundle.items);
  if (computedTotal !== bundle.totalCents) {
    violations.push({
      code: "TOTAL_MISMATCH",
      message: `Declared total ${bundle.totalCents} does not match computed total ${computedTotal}.`,
    });
  }
  if (computedTotal > ctx.budgetCents) {
    violations.push({
      code: "OVER_BUDGET_TOTAL",
      message: `Bundle total ${computedTotal} exceeds budget ${ctx.budgetCents}.`,
    });
  }

  if (ctx.restrictions.includes("LIMITED_OUTLETS")) {
    const outlets = bundle.items.reduce(
      (acc, item) => acc + item.product.outletsRequired * item.quantity,
      0,
    );
    if (outlets > LIMITED_OUTLETS_BUNDLE_MAX) {
      violations.push({
        code: "OUTLET_BUDGET_EXCEEDED",
        message: `Bundle needs ${outlets} outlets but the room allows at most ${LIMITED_OUTLETS_BUNDLE_MAX}.`,
      });
    }
  }

  return { valid: violations.length === 0, violations };
}

// Swap `outProductId` for `inProduct`, revalidating everything. Returns the
// new bundle or the violations that make the swap illegal.
export function swapBundleItem(
  bundle: ProposedBundle,
  outProductId: string,
  inProduct: CatalogProduct,
  ctx: ScoringContext,
):
  | { ok: true; bundle: ProposedBundle }
  | { ok: false; violations: BundleViolation[] } {
  const index = bundle.items.findIndex((i) => i.product.id === outProductId);
  if (index === -1) {
    return {
      ok: false,
      violations: [
        {
          code: "INELIGIBLE_ITEM",
          message: "Product being swapped out is not in the bundle.",
          productId: outProductId,
        },
      ],
    };
  }

  const items = bundle.items.map((item, i) =>
    i === index
      ? {
          ...item,
          product: inProduct,
          priceSnapshotCents: inProduct.priceCents,
          alternatives: [
            item.product,
            ...item.alternatives.filter((a) => a.id !== inProduct.id),
          ].slice(0, MAX_ALTERNATIVES_PER_ITEM),
        }
      : item,
  );
  const totalCents = computeBundleTotal(items);
  const next: ProposedBundle = {
    items,
    totalCents,
    remainingBudgetCents: ctx.budgetCents - totalCents,
  };

  const validation = validateBundle(next, ctx);
  if (!validation.valid) {
    return { ok: false, violations: validation.violations };
  }
  return { ok: true, bundle: next };
}
