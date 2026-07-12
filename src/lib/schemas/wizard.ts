// Per-step wizard contracts. Each step validates only its own fields;
// the full projectDraftSchema/projectSubmissionSchema remain the source of
// truth for whole-project validity (src/lib/schemas/project.ts).

import { z } from "zod";
import {
  PRIORITIES,
  RESTRICTIONS,
  ROOM_TYPES,
  STYLES,
} from "@/lib/domain/enums";
import {
  BUDGET_MAX_CENTS,
  BUDGET_MIN_CENTS,
  projectNameSchema,
  retainedFurnitureItemSchema,
  ROOM_DIM_MAX_CM,
  ROOM_DIM_MIN_CM,
  ROOM_HEIGHT_MAX_CM,
  ROOM_HEIGHT_MIN_CM,
} from "./project";

export const WIZARD_STEPS = [
  "basics",
  "budget",
  "dimensions",
  "style",
  "details",
  "photos",
  "review",
] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

export const WIZARD_STEP_TITLES: Record<WizardStep, string> = {
  basics: "The basics",
  budget: "Your budget",
  dimensions: "Room size",
  style: "Style & color",
  details: "Restrictions & priorities",
  photos: "Room photos",
  review: "Review",
};

export const basicsStepSchema = z.object({
  name: projectNameSchema,
  roomType: z.enum(ROOM_TYPES, "Choose a room type"),
});
export type BasicsStepInput = z.infer<typeof basicsStepSchema>;

// The browser submits dollars; the server converts to integer cents before
// range-checking. Never store or compute money in floats past this point.
export const budgetStepSchema = z.object({
  budgetDollars: z.coerce
    .number("Enter your budget")
    .min(BUDGET_MIN_CENTS / 100, `At least $${BUDGET_MIN_CENTS / 100}`)
    .max(BUDGET_MAX_CENTS / 100, `At most $${BUDGET_MAX_CENTS / 100}`),
  currency: z.literal("USD").default("USD"),
});
export type BudgetStepInput = z.infer<typeof budgetStepSchema>;

export function dollarsToCents(dollars: number): number {
  return Math.round(dollars * 100);
}

export const dimensionsStepSchema = z.object({
  roomWidthCm: z.coerce
    .number("Room width is required")
    .int("Whole centimeters only")
    .min(ROOM_DIM_MIN_CM, `At least ${ROOM_DIM_MIN_CM} cm`)
    .max(ROOM_DIM_MAX_CM, `At most ${ROOM_DIM_MAX_CM} cm`),
  roomLengthCm: z.coerce
    .number("Room length is required")
    .int("Whole centimeters only")
    .min(ROOM_DIM_MIN_CM, `At least ${ROOM_DIM_MIN_CM} cm`)
    .max(ROOM_DIM_MAX_CM, `At most ${ROOM_DIM_MAX_CM} cm`),
  roomHeightCm: z.coerce
    .number("Ceiling height is required")
    .int("Whole centimeters only")
    .min(ROOM_HEIGHT_MIN_CM, `At least ${ROOM_HEIGHT_MIN_CM} cm`)
    .max(ROOM_HEIGHT_MAX_CM, `At most ${ROOM_HEIGHT_MAX_CM} cm`),
});
export type DimensionsStepInput = z.infer<typeof dimensionsStepSchema>;

export const styleStepSchema = z.object({
  styles: z
    .array(z.enum(STYLES))
    .min(1, "Pick at least one style")
    .max(3, "Pick at most three styles"),
  colorPreferences: z
    .array(z.string().trim().min(1).max(30))
    .max(6, "At most six colors"),
});
export type StyleStepInput = z.infer<typeof styleStepSchema>;

export const detailsStepSchema = z.object({
  restrictions: z.array(z.enum(RESTRICTIONS)),
  priorities: z
    .array(z.enum(PRIORITIES))
    .min(1, "Pick at least one priority")
    .max(4, "Pick at most four priorities"),
  retainedFurniture: z
    .array(retainedFurnitureItemSchema)
    .max(10, "At most ten items"),
  notes: z.string().trim().max(2000, "Keep notes under 2000 characters"),
});
export type DetailsStepInput = z.infer<typeof detailsStepSchema>;

export function isWizardStep(value: string): value is WizardStep {
  return (WIZARD_STEPS as readonly string[]).includes(value);
}

export function nextStep(step: WizardStep): WizardStep | null {
  const index = WIZARD_STEPS.indexOf(step);
  return index >= 0 && index < WIZARD_STEPS.length - 1
    ? WIZARD_STEPS[index + 1]
    : null;
}

export function previousStep(step: WizardStep): WizardStep | null {
  const index = WIZARD_STEPS.indexOf(step);
  return index > 0 ? WIZARD_STEPS[index - 1] : null;
}
