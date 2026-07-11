import { describe, expect, it } from "vitest";
import {
  buildBundle,
  computeBundleTotal,
  deriveSlots,
  swapBundleItem,
  validateBundle,
} from "@/lib/recommendation/bundle";
import { makeProduct, makeScoringContext } from "./helpers";

const catalog = [
  makeProduct({
    id: "lamp",
    slug: "lamp",
    category: "LIGHTING",
    priceCents: 3_000,
    functionTags: ["BETTER_LIGHTING"],
    outletsRequired: 1,
  }),
  makeProduct({
    id: "lamp-pricey",
    slug: "lamp-pricey",
    category: "LIGHTING",
    priceCents: 9_000,
    functionTags: ["BETTER_LIGHTING"],
    outletsRequired: 1,
  }),
  makeProduct({
    id: "rug",
    slug: "rug",
    category: "RUG",
    priceCents: 8_000,
    widthCm: 160,
    depthCm: 120,
    functionTags: ["VISUAL_WARMTH"],
  }),
  makeProduct({
    id: "throw",
    slug: "throw",
    category: "TEXTILE",
    priceCents: 3_500,
    functionTags: ["VISUAL_WARMTH"],
  }),
  makeProduct({
    id: "drill-shelf",
    slug: "drill-shelf",
    category: "STORAGE",
    priceCents: 4_000,
    requiresDrilling: true,
    functionTags: ["MORE_STORAGE"],
  }),
];

describe("deriveSlots", () => {
  it("derives essential slots from priorities, essentials first", () => {
    const slots = deriveSlots(["BETTER_LIGHTING", "VISUAL_WARMTH"]);
    const essentialCategories = slots
      .filter((s) => s.role === "ESSENTIAL")
      .map((s) => s.category);
    expect(essentialCategories).toEqual(
      expect.arrayContaining(["LIGHTING", "TEXTILE", "RUG"]),
    );
    expect(slots[0].role).toBe("ESSENTIAL");
  });
});

describe("buildBundle", () => {
  it("builds a within-budget bundle from eligible products only", () => {
    const ctx = makeScoringContext({
      budgetCents: 20_000,
      priorities: ["BETTER_LIGHTING", "VISUAL_WARMTH"],
      restrictions: ["NO_DRILLING"],
    });
    const bundle = buildBundle(catalog, ctx);
    expect(bundle.items.length).toBeGreaterThan(0);
    expect(bundle.totalCents).toBeLessThanOrEqual(ctx.budgetCents);
    expect(bundle.items.map((i) => i.product.id)).not.toContain("drill-shelf");
    expect(validateBundle(bundle, ctx).valid).toBe(true);
  });

  it("never exceeds budget even when slots remain", () => {
    const ctx = makeScoringContext({
      budgetCents: 3_200,
      priorities: ["BETTER_LIGHTING", "VISUAL_WARMTH"],
    });
    const bundle = buildBundle(catalog, ctx);
    expect(bundle.totalCents).toBeLessThanOrEqual(3_200);
  });

  it("records price snapshots and alternatives", () => {
    const ctx = makeScoringContext({
      budgetCents: 30_000,
      priorities: ["BETTER_LIGHTING"],
    });
    const bundle = buildBundle(catalog, ctx);
    const lighting = bundle.items.find(
      (i) => i.product.category === "LIGHTING",
    );
    expect(lighting).toBeDefined();
    expect(lighting!.priceSnapshotCents).toBe(lighting!.product.priceCents);
    expect(lighting!.alternatives.length).toBeGreaterThanOrEqual(1);
  });

  it("respects the bundle-level outlet cap under LIMITED_OUTLETS", () => {
    const outletHungry = [
      makeProduct({
        id: "l1",
        slug: "l1",
        category: "LIGHTING",
        priceCents: 1_000,
        outletsRequired: 1,
        functionTags: ["BETTER_LIGHTING"],
      }),
      makeProduct({
        id: "p1",
        slug: "p1",
        category: "POWER",
        priceCents: 1_000,
        outletsRequired: 1,
        functionTags: ["CABLE_MANAGEMENT"],
      }),
      makeProduct({
        id: "c1",
        slug: "c1",
        category: "CABLE_MANAGEMENT",
        priceCents: 1_000,
        outletsRequired: 1,
        functionTags: ["CABLE_MANAGEMENT"],
      }),
    ];
    const ctx = makeScoringContext({
      budgetCents: 50_000,
      priorities: ["BETTER_LIGHTING", "CABLE_MANAGEMENT"],
      restrictions: ["LIMITED_OUTLETS"],
    });
    const bundle = buildBundle(outletHungry, ctx);
    const outlets = bundle.items.reduce(
      (acc, i) => acc + i.product.outletsRequired * i.quantity,
      0,
    );
    expect(outlets).toBeLessThanOrEqual(2);
    expect(validateBundle(bundle, ctx).valid).toBe(true);
  });
});

describe("computeBundleTotal", () => {
  it("multiplies quantities and skips already-owned items", () => {
    expect(
      computeBundleTotal([
        { priceSnapshotCents: 1_000, quantity: 2 },
        { priceSnapshotCents: 5_000, quantity: 1, alreadyOwned: true },
        { priceSnapshotCents: 250, quantity: 4 },
      ]),
    ).toBe(3_000);
  });
});

describe("validateBundle", () => {
  it("flags over-budget totals, ineligible items, and total mismatches", () => {
    const ctx = makeScoringContext({ budgetCents: 5_000 });
    const oversized = {
      items: [
        {
          product: makeProduct({ priceCents: 6_000 }),
          role: "ESSENTIAL" as const,
          quantity: 1,
          priceSnapshotCents: 6_000,
          alternatives: [],
          servesPriority: null,
        },
      ],
      totalCents: 6_000,
      remainingBudgetCents: -1_000,
    };
    const result = validateBundle(oversized, ctx);
    expect(result.valid).toBe(false);
    const codes = result.violations.map((v) => v.code);
    expect(codes).toContain("OVER_BUDGET_TOTAL");
    expect(codes).toContain("INELIGIBLE_ITEM"); // it is also over per-item budget

    const mismatched = { ...oversized, totalCents: 1 };
    expect(
      validateBundle(mismatched, ctx).violations.map((v) => v.code),
    ).toContain("TOTAL_MISMATCH");
  });
});

describe("swapBundleItem", () => {
  const ctx = makeScoringContext({
    budgetCents: 15_000,
    priorities: ["BETTER_LIGHTING"],
  });

  function baseBundle() {
    return buildBundle(catalog, ctx);
  }

  it("swaps to an eligible alternative and updates totals", () => {
    const bundle = baseBundle();
    const current = bundle.items[0];
    const replacement = catalog.find((p) => p.id === "lamp-pricey")!;
    const result = swapBundleItem(bundle, current.product.id, replacement, ctx);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(
        result.bundle.items.find((i) => i.product.id === "lamp-pricey"),
      ).toBeDefined();
      expect(result.bundle.totalCents).toBe(
        computeBundleTotal(result.bundle.items),
      );
      expect(result.bundle.remainingBudgetCents).toBe(
        ctx.budgetCents - result.bundle.totalCents,
      );
    }
  });

  it("rejects swaps to oversized products", () => {
    const bundle = baseBundle();
    const oversizedRug = makeProduct({
      id: "huge-rug",
      slug: "huge-rug",
      category: "RUG",
      priceCents: 2_000,
      widthCm: 900,
      depthCm: 900,
    });
    const result = swapBundleItem(
      bundle,
      bundle.items[0].product.id,
      oversizedRug,
      ctx,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.violations.map((v) => v.code)).toContain(
        "INELIGIBLE_ITEM",
      );
    }
  });

  it("rejects swaps to unavailable products", () => {
    const bundle = baseBundle();
    const gone = makeProduct({
      id: "gone",
      slug: "gone",
      category: "LIGHTING",
      stockStatus: "OUT_OF_STOCK",
    });
    const result = swapBundleItem(
      bundle,
      bundle.items[0].product.id,
      gone,
      ctx,
    );
    expect(result.ok).toBe(false);
  });

  it("rejects swaps that push the bundle over budget", () => {
    const tightCtx = makeScoringContext({
      budgetCents: 3_100,
      priorities: ["BETTER_LIGHTING"],
    });
    const bundle = buildBundle(catalog, tightCtx);
    const pricey = catalog.find((p) => p.id === "lamp-pricey")!;
    const result = swapBundleItem(
      bundle,
      bundle.items[0].product.id,
      pricey,
      tightCtx,
    );
    expect(result.ok).toBe(false);
  });

  it("fails cleanly when the outgoing product is not in the bundle", () => {
    const result = swapBundleItem(
      baseBundle(),
      "not-in-bundle",
      catalog[0],
      ctx,
    );
    expect(result.ok).toBe(false);
  });
});
