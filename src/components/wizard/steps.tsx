"use client";

// Field groups for each wizard step. Defaults come from the server; all
// validation authority stays in the server actions.

import type { Project } from "@/generated/prisma/client";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  RESTRICTION_LABELS,
  RESTRICTIONS,
  ROOM_TYPE_LABELS,
  ROOM_TYPES,
  STYLE_LABELS,
  STYLES,
} from "@/lib/domain/enums";
import type { RetainedFurnitureInput } from "@/lib/schemas/project";
import { CheckboxCardGroup, TextField } from "@/components/fields";
import { RetainedFurnitureField } from "./retained-furniture-field";

type FieldErrors = Record<string, string> | undefined;

const STYLE_DESCRIPTIONS: Record<(typeof STYLES)[number], string> = {
  WARM_MINIMAL: "Soft neutrals, clean lines, warm light",
  DARK_AMBIENT: "Deep tones, layered low lighting",
  JAPANDI: "Japanese-Scandinavian calm, natural materials",
  SOFT_MODERN: "Rounded shapes, muted contemporary palette",
  COZY_STUDENT: "Practical comfort on a student budget",
  CLEAN_NEUTRAL: "Bright, tidy, unfussy neutrals",
};

export function BasicsFields({
  project,
  fieldErrors,
}: {
  project?: Pick<Project, "name" | "roomType">;
  fieldErrors: FieldErrors;
}) {
  return (
    <>
      <TextField
        label="Project name"
        name="name"
        defaultValue={project?.name}
        error={fieldErrors?.name}
        hint="Something you'll recognize — “Dorm refresh”, “Bedroom reset”…"
        required
      />
      <CheckboxCardGroup
        legend="What kind of room is it?"
        name="roomType"
        multiple={false}
        options={ROOM_TYPES.map((value) => ({
          value,
          label: ROOM_TYPE_LABELS[value],
        }))}
        defaultSelected={project?.roomType ? [project.roomType] : []}
        error={fieldErrors?.roomType}
      />
    </>
  );
}

export function BudgetFields({
  project,
  fieldErrors,
}: {
  project: Pick<Project, "budgetCents">;
  fieldErrors: FieldErrors;
}) {
  return (
    <>
      <TextField
        label="Total budget"
        name="budgetDollars"
        type="number"
        inputMode="decimal"
        suffix="USD"
        defaultValue={
          project.budgetCents != null
            ? (project.budgetCents / 100).toFixed(2)
            : ""
        }
        error={fieldErrors?.budgetDollars}
        hint="Everything in the plan — products, alternatives, the lot — stays under this number. Most beta rooms run $75–$500."
        required
      />
    </>
  );
}

export function DimensionsFields({
  project,
  fieldErrors,
}: {
  project: Pick<Project, "roomWidthCm" | "roomLengthCm" | "roomHeightCm">;
  fieldErrors: FieldErrors;
}) {
  return (
    <div className="grid gap-6 sm:grid-cols-3">
      <TextField
        label="Width"
        name="roomWidthCm"
        type="number"
        inputMode="numeric"
        suffix="cm"
        defaultValue={project.roomWidthCm}
        error={fieldErrors?.roomWidthCm}
        hint="10 ft ≈ 305 cm"
        required
      />
      <TextField
        label="Length"
        name="roomLengthCm"
        type="number"
        inputMode="numeric"
        suffix="cm"
        defaultValue={project.roomLengthCm}
        error={fieldErrors?.roomLengthCm}
        hint="12 ft ≈ 366 cm"
        required
      />
      <TextField
        label="Ceiling height"
        name="roomHeightCm"
        type="number"
        inputMode="numeric"
        suffix="cm"
        defaultValue={project.roomHeightCm}
        error={fieldErrors?.roomHeightCm}
        hint="8 ft ≈ 244 cm"
        required
      />
    </div>
  );
}

export function StyleFields({
  project,
  fieldErrors,
}: {
  project: Pick<Project, "styles" | "colorPreferences">;
  fieldErrors: FieldErrors;
}) {
  return (
    <>
      <CheckboxCardGroup
        legend="Which styles feel like you?"
        name="styles"
        max={3}
        options={STYLES.map((value) => ({
          value,
          label: STYLE_LABELS[value],
          description: STYLE_DESCRIPTIONS[value],
        }))}
        defaultSelected={project.styles}
        error={fieldErrors?.styles}
        hint="Pick one to three."
      />
      <TextField
        label="Colors you love (optional)"
        name="colorPreferences"
        defaultValue={project.colorPreferences.join(", ")}
        error={fieldErrors?.colorPreferences}
        hint="Comma-separated — e.g. “warm white, terracotta, sage”. Up to six."
      />
    </>
  );
}

export function DetailsFields({
  project,
  fieldErrors,
}: {
  project: Pick<
    Project,
    "restrictions" | "priorities" | "retainedFurniture" | "notes"
  >;
  fieldErrors: FieldErrors;
}) {
  const retained = Array.isArray(project.retainedFurniture)
    ? (project.retainedFurniture as unknown as RetainedFurnitureInput[])
    : [];
  return (
    <>
      <CheckboxCardGroup
        legend="Rental restrictions"
        name="restrictions"
        options={RESTRICTIONS.map((value) => ({
          value,
          label: RESTRICTION_LABELS[value],
        }))}
        defaultSelected={project.restrictions}
        error={fieldErrors?.restrictions}
        hint="These are hard limits — nothing in your plan will ever violate them."
      />
      <CheckboxCardGroup
        legend="What matters most?"
        name="priorities"
        max={4}
        options={PRIORITIES.map((value) => ({
          value,
          label: PRIORITY_LABELS[value],
        }))}
        defaultSelected={project.priorities}
        error={fieldErrors?.priorities}
        hint="Pick one to four priorities."
      />
      <RetainedFurnitureField
        defaultItems={retained}
        error={fieldErrors?.retainedFurniture}
      />
      <div>
        <label htmlFor="notes" className="block text-sm font-medium">
          Anything else? (optional)
        </label>
        <textarea
          id="notes"
          name="notes"
          rows={4}
          maxLength={2000}
          defaultValue={project.notes ?? ""}
          placeholder="Radiator under the window, roommate sleeps early, landlord is strict about walls…"
          className="mt-1.5 w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-foreground"
          aria-invalid={!!fieldErrors?.notes}
        />
        {fieldErrors?.notes ? (
          <p className="mt-1.5 text-sm text-danger">{fieldErrors.notes}</p>
        ) : null}
      </div>
    </>
  );
}
