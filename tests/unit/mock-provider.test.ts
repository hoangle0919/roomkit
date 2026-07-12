import { describe, expect, it } from "vitest";
import { mockTextProvider } from "@/lib/ai/mock";
import { buildBundle } from "@/lib/recommendation/bundle";
import type { ScoringContext } from "@/lib/recommendation/types";
import {
  bundleExplanationSchema,
  designStrategySchema,
  installationPlanSchema,
  normalizedRoomProfileSchema,
  roomAnalysisSchema,
  visualizationPromptSpecSchema,
} from "@/lib/schemas/ai";
import { SEED_PRODUCTS } from "@/lib/catalog/seed-products";
import { productInputSchema } from "@/lib/schemas/product";
import { makeScoringContext } from "./helpers";

const ctx: ScoringContext = makeScoringContext({
  budgetCents: 30_000,
  styles: ["JAPANDI"],
  priorities: ["BETTER_LIGHTING", "VISUAL_WARMTH"],
  restrictions: ["NO_DRILLING"],
  retainedFurniture: [{ label: "my desk", slot: "desk" }],
});

const catalog = SEED_PRODUCTS.map((raw) => {
  const parsed = productInputSchema.parse(raw);
  return { ...parsed, id: parsed.slug };
});

async function fullChain() {
  const profile = (
    await mockTextProvider.normalizeRoomProfile({
      intake: ctx,
      notes: "radiator under window",
    })
  ).data;
  const analysis = (
    await mockTextProvider.analyzeRoomPhotos({
      profile,
      images: [
        { imageId: "img1", uri: "/signed/1", mimeType: "image/jpeg" },
      ],
    })
  ).data;
  const strategy = (
    await mockTextProvider.generateDesignStrategy({ profile, analysis })
  ).data;
  const bundle = buildBundle(catalog, ctx);
  return { profile, analysis, strategy, bundle };
}

describe("mock text provider", () => {
  it("produces schema-valid output at every stage", async () => {
    const { profile, analysis, strategy, bundle } = await fullChain();
    expect(normalizedRoomProfileSchema.safeParse(profile).success).toBe(true);
    expect(roomAnalysisSchema.safeParse(analysis).success).toBe(true);
    expect(designStrategySchema.safeParse(strategy).success).toBe(true);

    const explanation = (
      await mockTextProvider.explainBundle({ profile, strategy, bundle })
    ).data;
    expect(bundleExplanationSchema.safeParse(explanation).success).toBe(true);
    expect(explanation.items).toHaveLength(bundle.items.length);

    const installation = (
      await mockTextProvider.generateInstallationPlan({
        profile,
        analysis,
        bundle,
      })
    ).data;
    expect(installationPlanSchema.safeParse(installation).success).toBe(true);
    // Installation steps reference only products in the bundle.
    const bundleIds = new Set(bundle.items.map((i) => i.product.id));
    for (const step of installation.steps) {
      for (const id of step.productIds) {
        expect(bundleIds.has(id)).toBe(true);
      }
    }

    const viz = (
      await mockTextProvider.buildVisualizationPrompt({
        profile,
        analysis,
        strategy,
        bundle,
      })
    ).data;
    expect(visualizationPromptSpecSchema.safeParse(viz).success).toBe(true);
    // Retained furniture must be preserved in the visualization.
    expect(viz.preserve).toContain("my desk");
  });

  it("is deterministic for identical inputs", async () => {
    const a = await fullChain();
    const b = await fullChain();
    expect(a.strategy).toEqual(b.strategy);
    expect(a.analysis).toEqual(b.analysis);
  });

  it("constraint review never clears deterministic violations", async () => {
    const { profile, bundle } = await fullChain();
    const review = (
      await mockTextProvider.reviewConstraints({
        profile,
        bundle,
        deterministicViolations: ["OVER_BUDGET_TOTAL"],
      })
    ).data;
    expect(review.confirmsDeterministicResult).toBe(false);
  });
});
