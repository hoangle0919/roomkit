import { describe, expect, it } from "vitest";
import { SEED_PRODUCTS } from "@/lib/catalog/seed-products";
import { evaluateProductEligibility } from "@/lib/recommendation/eligibility";
import { productInputSchema } from "@/lib/schemas/product";
import { makeEligibilityContext } from "./helpers";

describe("seed catalog", () => {
  it("contains exactly 40 products with unique slugs", () => {
    expect(SEED_PRODUCTS).toHaveLength(40);
    const slugs = new Set(SEED_PRODUCTS.map((p) => p.slug));
    expect(slugs.size).toBe(40);
  });

  it("every product passes boundary validation", () => {
    for (const product of SEED_PRODUCTS) {
      const result = productInputSchema.safeParse(product);
      expect(
        result.success,
        `seed product ${product.slug} failed validation: ${
          result.success ? "" : result.error.message
        }`,
      ).toBe(true);
    }
  });

  it("keeps eligibility-gate fixtures in place", () => {
    const bySlug = new Map(SEED_PRODUCTS.map((p) => [p.slug, p]));
    // Incomplete record repaired in Milestone 6 — dimensions now present.
    expect(bySlug.get("runner-rug-jute")?.widthCm).toBe(180);
    expect(bySlug.get("runner-rug-jute")?.depthCm).toBe(60);
    // Availability fixtures.
    expect(bySlug.get("accent-chair-boucle")?.stockStatus).toBe("OUT_OF_STOCK");
    expect(bySlug.get("picture-ledge-drill")?.stockStatus).toBe("DISCONTINUED");
    // Restriction fixtures.
    expect(bySlug.get("wall-sconce-plugin")?.requiresDrilling).toBe(true);
    expect(bySlug.get("led-strip-warm-white")?.requiresAdhesive).toBe(true);
    expect(bySlug.get("paper-lantern-floor-lamp")?.isFloorLamp).toBe(true);
  });

  it("a fully-restricted renter still has a usable catalog", () => {
    const ctx = makeEligibilityContext({
      budgetCents: 30_000,
      restrictions: [
        "NO_DRILLING",
        "NO_ADHESIVE",
        "NO_FLOOR_LAMPS",
        "NO_WALL_MOUNTED",
        "LIMITED_OUTLETS",
      ],
    });
    const eligible = SEED_PRODUCTS.map((raw) =>
      productInputSchema.parse(raw),
    ).filter(
      (p) =>
        evaluateProductEligibility(
          {
            ...p,
            id: p.slug,
          },
          ctx,
        ).eligible,
    );
    // The renter-safe core of the catalog must survive every restriction.
    expect(eligible.length).toBeGreaterThanOrEqual(20);
  });
});
