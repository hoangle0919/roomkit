import { describe, expect, it } from "vitest";
import {
  rankProducts,
  scoreProduct,
  validateWeights,
} from "@/lib/recommendation/scoring";
import { DEFAULT_SCORING_WEIGHTS } from "@/lib/recommendation/types";
import { makeProduct, makeScoringContext } from "./helpers";

describe("scoring", () => {
  it("default weights sum to 100 and produce scores in [0, 100]", () => {
    expect(() => validateWeights(DEFAULT_SCORING_WEIGHTS)).not.toThrow();
    const score = scoreProduct(makeProduct(), makeScoringContext());
    expect(score.total).toBeGreaterThanOrEqual(0);
    expect(score.total).toBeLessThanOrEqual(100);
  });

  it("rejects invalid weight configurations", () => {
    expect(() =>
      validateWeights({ ...DEFAULT_SCORING_WEIGHTS, styleMatch: 90 }),
    ).toThrow(/sum to 100/);
    expect(() =>
      validateWeights({
        ...DEFAULT_SCORING_WEIGHTS,
        styleMatch: -10,
        functionalRelevance: 60,
      }),
    ).toThrow(/non-negative/);
  });

  it("scores style-matched products above mismatched ones", () => {
    const ctx = makeScoringContext({ styles: ["JAPANDI"] });
    const matched = scoreProduct(
      makeProduct({ styleTags: ["JAPANDI"] }),
      ctx,
    );
    const mismatched = scoreProduct(
      makeProduct({ styleTags: ["DARK_AMBIENT"] }),
      ctx,
    );
    expect(matched.total).toBeGreaterThan(mismatched.total);
  });

  it("scores priority-relevant products above irrelevant ones", () => {
    const ctx = makeScoringContext({ priorities: ["CABLE_MANAGEMENT"] });
    const relevant = scoreProduct(
      makeProduct({ functionTags: ["CABLE_MANAGEMENT"] }),
      ctx,
    );
    const irrelevant = scoreProduct(
      makeProduct({ functionTags: ["BETTER_SLEEP"] }),
      ctx,
    );
    expect(relevant.total).toBeGreaterThan(irrelevant.total);
  });

  it("penalizes products that consume most of the budget", () => {
    const ctx = makeScoringContext({ budgetCents: 20_000 });
    const cheap = scoreProduct(makeProduct({ priceCents: 2_000 }), ctx);
    const expensive = scoreProduct(makeProduct({ priceCents: 15_000 }), ctx);
    expect(cheap.components.budgetEfficiency).toBeGreaterThan(
      expensive.components.budgetEfficiency,
    );
  });

  it("supports custom weight configurations", () => {
    const ctx = makeScoringContext({ styles: ["JAPANDI"] });
    const product = makeProduct({ styleTags: ["JAPANDI"] });
    const styleHeavy = scoreProduct(product, ctx, {
      styleMatch: 100,
      functionalRelevance: 0,
      budgetEfficiency: 0,
      sizeCompatibility: 0,
      colorCompatibility: 0,
      shippingAvailability: 0,
    });
    expect(styleHeavy.total).toBe(100);
  });

  it("ranks deterministically with stable tie-breaks", () => {
    const ctx = makeScoringContext();
    const products = [
      makeProduct({ id: "b", slug: "b-product" }),
      makeProduct({ id: "a", slug: "a-product" }),
    ];
    const ranked1 = rankProducts(products, ctx);
    const ranked2 = rankProducts([...products].reverse(), ctx);
    expect(ranked1.map((r) => r.product.id)).toEqual(
      ranked2.map((r) => r.product.id),
    );
    // Equal scores and prices tie-break on slug.
    expect(ranked1[0].product.slug).toBe("a-product");
  });
});
