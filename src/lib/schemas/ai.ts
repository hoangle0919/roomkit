// Structured-output contracts for every AI stage. Raw model text is never
// rendered or persisted as a result — providers must produce JSON that
// parses against these schemas, and inferences carry confidence so the UI
// and admins can distinguish user facts from model guesses.

import { z } from "zod";
import { PRIORITIES, ROOM_TYPES, STYLES } from "@/lib/domain/enums";

export const PROMPT_VERSION = "2026-07-11.p0";

const confidence = z.enum(["HIGH", "MEDIUM", "LOW"]);

// An observation the model made (as opposed to a fact the user entered).
const inference = <T extends z.ZodType>(value: T) =>
  z.object({
    value,
    confidence,
    source: z.literal("MODEL_INFERENCE").default("MODEL_INFERENCE"),
  });

// --- Stage 1: input normalization ---------------------------------------

export const normalizedRoomProfileSchema = z.object({
  roomType: z.enum(ROOM_TYPES),
  budgetCents: z.int().positive(),
  dimensionsCm: z.object({
    width: z.int().positive(),
    length: z.int().positive(),
    height: z.int().positive(),
  }),
  styles: z.array(z.enum(STYLES)).min(1),
  priorities: z.array(z.enum(PRIORITIES)).min(1),
  restrictions: z.array(z.string()),
  colorPreferences: z.array(z.string()),
  retainedFurniture: z.array(
    z.object({ label: z.string(), slot: z.string().nullable() }),
  ),
  // Normalized free-text notes, stripped of anything that is not
  // design-relevant. Empty string when the user wrote nothing usable.
  normalizedNotes: z.string().max(2_000),
  // Anything ambiguous or contradictory the pipeline should surface.
  clarifications: z.array(z.string()).default([]),
});
export type NormalizedRoomProfile = z.infer<typeof normalizedRoomProfileSchema>;

// --- Stage 2: room analysis ----------------------------------------------

export const roomAnalysisSchema = z.object({
  lightingCondition: inference(
    z.enum(["DARK", "DIM", "MODERATE", "BRIGHT"]),
  ),
  dominantColors: z.array(z.string()).max(6),
  detectedFixtures: z.array(
    z.object({
      kind: z.enum([
        "DOOR",
        "WINDOW",
        "CLOSET",
        "RADIATOR",
        "OUTLET",
        "CEILING_LIGHT",
        "OTHER_FIXED",
      ]),
      description: z.string().max(200),
      confidence,
    }),
  ),
  detectedFurniture: z.array(
    z.object({
      label: z.string().max(80),
      appearsRetained: z.boolean(),
      confidence,
    }),
  ),
  clutterLevel: inference(z.enum(["LOW", "MODERATE", "HIGH"])),
  observations: z.array(z.string().max(300)).max(10),
  // Free-form hazards or constraints the photos reveal (e.g. sloped ceiling).
  cautions: z.array(z.string().max(300)).default([]),
});
export type RoomAnalysis = z.infer<typeof roomAnalysisSchema>;

// --- Stage 3: design strategy ----------------------------------------------

export const designStrategySchema = z.object({
  conceptTitle: z.string().min(3).max(80),
  summary: z.string().min(20).max(1_200),
  colorPalette: z
    .array(
      z.object({
        name: z.string().max(40),
        hex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
        role: z.enum(["BASE", "SURFACE", "ACCENT"]),
      }),
    )
    .min(3)
    .max(6),
  lightingPlan: z.string().min(20).max(1_200),
  layoutPlan: z.string().min(20).max(1_200),
  focusAreas: z.array(z.string().max(120)).min(1).max(5),
  warnings: z.array(z.string().max(300)).default([]),
});
export type DesignStrategy = z.infer<typeof designStrategySchema>;

// --- Stage 6a: bundle explanation -----------------------------------------

export const bundleExplanationSchema = z.object({
  narrative: z.string().min(20).max(1_500),
  items: z.array(
    z.object({
      productId: z.string(),
      rationale: z.string().min(10).max(400),
      placement: z.string().min(5).max(300),
    }),
  ),
  // Model-proposed adjustments are advisory only; deterministic validation
  // decides whether they can be applied.
  suggestions: z.array(z.string().max(300)).default([]),
});
export type BundleExplanation = z.infer<typeof bundleExplanationSchema>;

// --- Stage 6b: installation plan -------------------------------------------

export const installationPlanSchema = z.object({
  steps: z
    .array(
      z.object({
        order: z.int().positive(),
        title: z.string().min(3).max(120),
        instructions: z.string().min(10).max(800),
        // Product ids this step references; used to keep the guide
        // synchronized when the bundle changes.
        productIds: z.array(z.string()).default([]),
        toolsNeeded: z.array(z.string().max(60)).default([]),
        estimatedMinutes: z.int().positive().max(480).nullable(),
        renterSafe: z.boolean(),
      }),
    )
    .min(1),
  totalEstimatedMinutes: z.int().positive().nullable(),
  generalTips: z.array(z.string().max(300)).default([]),
});
export type InstallationPlan = z.infer<typeof installationPlanSchema>;

// --- Stage 7 assist: constraint review --------------------------------------

export const constraintReviewSchema = z.object({
  // The model may flag additional soft concerns; it cannot clear hard
  // violations — those come from deterministic validation only.
  additionalWarnings: z.array(z.string().max(300)).default([]),
  confirmsDeterministicResult: z.boolean(),
  notesForAdmin: z.array(z.string().max(300)).default([]),
});
export type ConstraintReview = z.infer<typeof constraintReviewSchema>;

// --- Stage 8: visualization prompt -------------------------------------------

export const visualizationPromptSpecSchema = z.object({
  basePrompt: z.string().min(20).max(2_000),
  preserve: z.array(z.string().max(120)).min(1),
  apply: z.array(z.string().max(200)).min(1),
  avoid: z.array(z.string().max(120)).default([]),
  styleKeywords: z.array(z.string().max(40)).min(1).max(10),
});
export type VisualizationPromptSpec = z.infer<
  typeof visualizationPromptSpecSchema
>;

// Parse helper that never throws raw provider text into the app: failures
// return a typed error the pipeline records on the generation run.
export function parseProviderJson<T extends z.ZodType>(
  schema: T,
  raw: string,
): { ok: true; data: z.infer<T> } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "Provider returned malformed JSON" };
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    return {
      ok: false,
      error: `Provider output failed schema validation: ${result.error.issues
        .slice(0, 5)
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")}`,
    };
  }
  return { ok: true, data: result.data };
}
