import { describe, expect, it } from "vitest";
import { validateBundle } from "@/lib/recommendation/bundle";
import {
  buildTieredBundles,
  tierBudgetCents,
} from "@/lib/recommendation/tiers";
import { productInputSchema } from "@/lib/schemas/product";
import { SEED_PRODUCTS } from "@/lib/catalog/seed-products";
import { makeScoringContext } from "./helpers";

const catalog = SEED_PRODUCTS.map((raw) => {
  const parsed = productInputSchema.parse(raw);
  return { ...parsed, id: parsed.slug };
});

describe("tiered bundles", () => {
  const ctx = makeScoringContext({
    budgetCents: 30_000,
    styles: ["JAPANDI", "WARM_MINIMAL"],
    priorities: ["BETTER_LIGHTING", "VISUAL_WARMTH", "BETTER_STUDY_SETUP"],
    restrictions: ["NO_DRILLING"],
    colorPreferences: ["warm white", "natural"],
  });

  it("computes tier budgets deterministically", () => {
    expect(tierBudgetCents(30_000, "STANDARD")).toBe(30_000);
    expect(tierBudgetCents(30_000, "LOWER_BUDGET")).toBe(19_500);
    expect(tierBudgetCents(30_000, "UPGRADED")).toBe(45_000);
  });

  it("every tier validates against its own budget target", () => {
    const { tiers } = buildTieredBundles(catalog, ctx);
    for (const tier of ["STANDARD", "LOWER_BUDGET", "UPGRADED"] as const) {
      const { bundle, budgetCents } = tiers[tier];
      expect(bundle.items.length, tier).toBeGreaterThan(0);
      expect(bundle.totalCents, tier).toBeLessThanOrEqual(budgetCents);
      const validation = validateBundle(bundle, {
        ...ctx,
        budgetCents,
      });
      expect(validation.valid, `${tier}: ${JSON.stringify(validation.violations)}`).toBe(
        true,
      );
    }
  });

  it("the standard tier never exceeds the user budget", () => {
    const { tiers } = buildTieredBundles(catalog, ctx);
    expect(tiers.STANDARD.bundle.totalCents).toBeLessThanOrEqual(
      ctx.budgetCents,
    );
    expect(tiers.STANDARD.bundle.remainingBudgetCents).toBeGreaterThanOrEqual(
      0,
    );
  });

  it("lower tier costs at most the standard tier", () => {
    const { tiers } = buildTieredBundles(catalog, ctx);
    expect(tiers.LOWER_BUDGET.bundle.totalCents).toBeLessThanOrEqual(
      tiers.STANDARD.bundle.totalCents,
    );
  });

  it("restrictions hold across every tier", () => {
    const restricted = makeScoringContext({
      budgetCents: 50_000,
      styles: ["SOFT_MODERN"],
      priorities: ["BETTER_LIGHTING", "MORE_STORAGE"],
      restrictions: [
        "NO_DRILLING",
        "NO_ADHESIVE",
        "NO_FLOOR_LAMPS",
        "NO_WALL_MOUNTED",
        "LIMITED_OUTLETS",
      ],
    });
    const { tiers } = buildTieredBundles(catalog, restricted);
    for (const tier of ["STANDARD", "LOWER_BUDGET", "UPGRADED"] as const) {
      for (const item of tiers[tier].bundle.items) {
        expect(item.product.requiresDrilling, item.product.slug).toBe(false);
        expect(item.product.requiresAdhesive, item.product.slug).toBe(false);
        expect(item.product.isFloorLamp, item.product.slug).toBe(false);
        expect(item.product.isWallMounted, item.product.slug).toBe(false);
      }
      const outlets = tiers[tier].bundle.items.reduce(
        (acc, i) => acc + i.product.outletsRequired * i.quantity,
        0,
      );
      expect(outlets).toBeLessThanOrEqual(2);
    }
  });

  it("out-of-stock and discontinued seeds never enter any tier", () => {
    const { tiers } = buildTieredBundles(catalog, ctx);
    const slugs = Object.values(tiers).flatMap(({ bundle }) =>
      bundle.items.map((i) => i.product.slug),
    );
    expect(slugs).not.toContain("accent-chair-boucle");
    expect(slugs).not.toContain("picture-ledge-drill");
  });
});
