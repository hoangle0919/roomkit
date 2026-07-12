// Tiered bundle construction. The STANDARD tier is the contract: it can
// never exceed the user's budget. LOWER_BUDGET rebuilds against a reduced
// target for tighter wallets; UPGRADED rebuilds against a larger aspirational
// target and is always labeled with its own explicit budget in the UI —
// it never silently replaces the standard plan.

import type { PlanTier } from "@/lib/domain/enums";
import { buildBundle } from "./bundle";
import type {
  CatalogProduct,
  ProposedBundle,
  ScoringContext,
  ScoringWeights,
} from "./types";
import { DEFAULT_SCORING_WEIGHTS } from "./types";

export const TIER_BUDGET_FACTORS: Record<PlanTier, number> = {
  STANDARD: 1,
  LOWER_BUDGET: 0.65,
  UPGRADED: 1.5,
};

export interface TieredBundles {
  tiers: Record<PlanTier, { bundle: ProposedBundle; budgetCents: number }>;
}

export function tierBudgetCents(
  budgetCents: number,
  tier: PlanTier,
): number {
  // Round down to whole cents; the tier budget is itself a hard cap.
  return Math.floor(budgetCents * TIER_BUDGET_FACTORS[tier]);
}

export function buildTieredBundles(
  catalog: CatalogProduct[],
  ctx: ScoringContext,
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS,
): TieredBundles {
  const tiers = {} as TieredBundles["tiers"];
  for (const tier of ["STANDARD", "LOWER_BUDGET", "UPGRADED"] as const) {
    const budgetCents = tierBudgetCents(ctx.budgetCents, tier);
    const tierCtx: ScoringContext = { ...ctx, budgetCents };
    tiers[tier] = {
      bundle: buildBundle(catalog, tierCtx, weights),
      budgetCents,
    };
  }
  return { tiers };
}
