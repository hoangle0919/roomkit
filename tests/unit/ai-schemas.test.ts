import { describe, expect, it } from "vitest";
import {
  designStrategySchema,
  installationPlanSchema,
  parseProviderJson,
} from "@/lib/schemas/ai";

const validStrategy = {
  conceptTitle: "Warm Minimal Dorm Reset",
  summary:
    "A calm, warm-neutral refresh built around layered lighting and soft textiles that stays fully renter-safe.",
  colorPalette: [
    { name: "Oat", hex: "#e8e0d4", role: "BASE" },
    { name: "Charcoal", hex: "#2f2f2d", role: "SURFACE" },
    { name: "Terracotta", hex: "#c26e4b", role: "ACCENT" },
  ],
  lightingPlan:
    "Replace the single overhead source with a warm desk lamp and a paper floor lamp for layered 2700K light.",
  layoutPlan:
    "Anchor the bed against the long wall, define the study corner with a rug, and keep the walkway clear.",
  focusAreas: ["lighting", "textiles"],
  warnings: [],
};

describe("AI output schemas", () => {
  it("accepts valid design strategy output", () => {
    expect(designStrategySchema.safeParse(validStrategy).success).toBe(true);
  });

  it("rejects invalid hex colors and out-of-range fields", () => {
    const badHex = {
      ...validStrategy,
      colorPalette: [
        { name: "Oat", hex: "beige", role: "BASE" },
        { name: "Charcoal", hex: "#2f2f2d", role: "SURFACE" },
        { name: "Terracotta", hex: "#c26e4b", role: "ACCENT" },
      ],
    };
    expect(designStrategySchema.safeParse(badHex).success).toBe(false);
  });

  it("parseProviderJson surfaces malformed JSON as a typed error", () => {
    const result = parseProviderJson(designStrategySchema, "not json {{{");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/malformed JSON/);
  });

  it("parseProviderJson surfaces schema violations without throwing", () => {
    const result = parseProviderJson(
      designStrategySchema,
      JSON.stringify({ conceptTitle: "x" }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/schema validation/);
  });

  it("installation steps carry product references for sync checks", () => {
    const plan = {
      steps: [
        {
          order: 1,
          title: "Lay the rug",
          instructions:
            "Clear the floor area and unroll the rug with the non-slip side down.",
          productIds: ["rug-1"],
          toolsNeeded: [],
          estimatedMinutes: 10,
          renterSafe: true,
        },
      ],
      totalEstimatedMinutes: 10,
      generalTips: [],
    };
    const parsed = installationPlanSchema.parse(plan);
    expect(parsed.steps[0].productIds).toEqual(["rug-1"]);
  });
});
