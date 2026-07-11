// Boundary validation for project intake. Server actions must parse with
// these schemas — browser-side validation is a convenience, never trusted.

import { z } from "zod";
import {
  PRIORITIES,
  RESTRICTIONS,
  ROOM_TYPES,
  STYLES,
} from "@/lib/domain/enums";

// Money is integer cents. $75–$500 is the target audience band; we accept a
// wider but still sane range so the beta can observe real demand.
export const BUDGET_MIN_CENTS = 2_000; // $20
export const BUDGET_MAX_CENTS = 500_000; // $5,000

// Room dimensions in whole centimeters.
export const ROOM_DIM_MIN_CM = 100; // 1 m
export const ROOM_DIM_MAX_CM = 3_000; // 30 m
export const ROOM_HEIGHT_MIN_CM = 180;
export const ROOM_HEIGHT_MAX_CM = 600;

export const projectNameSchema = z
  .string()
  .trim()
  .min(1, "Project name is required")
  .max(80, "Keep the name under 80 characters");

export const retainedFurnitureItemSchema = z.object({
  label: z.string().trim().min(1).max(60),
  slot: z.string().trim().min(1).max(30).optional(),
});
export type RetainedFurnitureInput = z.infer<
  typeof retainedFurnitureItemSchema
>;

// Draft schema: every field beyond the name is optional so a draft can be
// saved at any wizard step, but any value that IS present must be valid.
export const projectDraftSchema = z.object({
  name: projectNameSchema,
  roomType: z.enum(ROOM_TYPES).nullish(),
  budgetCents: z
    .int()
    .min(BUDGET_MIN_CENTS)
    .max(BUDGET_MAX_CENTS)
    .nullish(),
  currency: z.literal("USD").default("USD"),
  roomWidthCm: z.int().min(ROOM_DIM_MIN_CM).max(ROOM_DIM_MAX_CM).nullish(),
  roomLengthCm: z.int().min(ROOM_DIM_MIN_CM).max(ROOM_DIM_MAX_CM).nullish(),
  roomHeightCm: z
    .int()
    .min(ROOM_HEIGHT_MIN_CM)
    .max(ROOM_HEIGHT_MAX_CM)
    .nullish(),
  styles: z.array(z.enum(STYLES)).max(3).default([]),
  colorPreferences: z
    .array(z.string().trim().min(1).max(30))
    .max(6)
    .default([]),
  restrictions: z.array(z.enum(RESTRICTIONS)).default([]),
  priorities: z.array(z.enum(PRIORITIES)).min(0).max(4).default([]),
  retainedFurniture: z.array(retainedFurnitureItemSchema).max(10).default([]),
  notes: z.string().trim().max(2_000).nullish(),
});
export type ProjectDraftInput = z.infer<typeof projectDraftSchema>;

// Submission schema: everything a generation run depends on becomes required.
export const projectSubmissionSchema = projectDraftSchema.extend({
  roomType: z.enum(ROOM_TYPES),
  budgetCents: z.int().min(BUDGET_MIN_CENTS).max(BUDGET_MAX_CENTS),
  roomWidthCm: z.int().min(ROOM_DIM_MIN_CM).max(ROOM_DIM_MAX_CM),
  roomLengthCm: z.int().min(ROOM_DIM_MIN_CM).max(ROOM_DIM_MAX_CM),
  roomHeightCm: z.int().min(ROOM_HEIGHT_MIN_CM).max(ROOM_HEIGHT_MAX_CM),
  styles: z.array(z.enum(STYLES)).min(1).max(3),
  priorities: z.array(z.enum(PRIORITIES)).min(1).max(4),
});
export type ProjectSubmissionInput = z.infer<typeof projectSubmissionSchema>;

// Which wizard steps are complete, for completeness tracking in the UI and
// as the server-side submit gate.
export function projectCompleteness(draft: Partial<ProjectDraftInput>): {
  complete: boolean;
  missing: string[];
} {
  const missing: string[] = [];
  if (!draft.name?.trim()) missing.push("name");
  if (!draft.roomType) missing.push("roomType");
  if (draft.budgetCents == null) missing.push("budget");
  if (
    draft.roomWidthCm == null ||
    draft.roomLengthCm == null ||
    draft.roomHeightCm == null
  ) {
    missing.push("dimensions");
  }
  if (!draft.styles || draft.styles.length === 0) missing.push("styles");
  if (!draft.priorities || draft.priorities.length === 0) {
    missing.push("priorities");
  }
  return { complete: missing.length === 0, missing };
}
