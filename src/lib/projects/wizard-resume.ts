import type { Project } from "@/generated/prisma/client";
import { projectCompleteness } from "@/lib/schemas/project";
import type { WizardStep } from "@/lib/schemas/wizard";

const MISSING_TO_STEP: Record<string, WizardStep> = {
  name: "basics",
  roomType: "basics",
  budget: "budget",
  dimensions: "dimensions",
  styles: "style",
  priorities: "details",
};

// Where "Continue" should land: the first step with missing data, or the
// review step when the draft is complete.
export function resumeStep(project: Project): {
  step: WizardStep;
  complete: boolean;
  missingCount: number;
} {
  const completeness = projectCompleteness({
    name: project.name,
    roomType: project.roomType,
    budgetCents: project.budgetCents,
    roomWidthCm: project.roomWidthCm,
    roomLengthCm: project.roomLengthCm,
    roomHeightCm: project.roomHeightCm,
    styles: project.styles,
    priorities: project.priorities,
  });
  if (completeness.complete) {
    return { step: "review", complete: true, missingCount: 0 };
  }
  return {
    step: MISSING_TO_STEP[completeness.missing[0]] ?? "basics",
    complete: false,
    missingCount: completeness.missing.length,
  };
}
