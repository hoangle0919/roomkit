"use server";

// Project wizard server actions. Every action independently:
//  1. resolves the user from cookies + PostgreSQL,
//  2. re-validates input with Zod (browser validation is untrusted),
//  3. scopes the write by ownerId (IDOR-proof by construction).

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { log } from "@/lib/log";
import { projectCompleteness } from "@/lib/schemas/project";
import {
  basicsStepSchema,
  budgetStepSchema,
  detailsStepSchema,
  dimensionsStepSchema,
  dollarsToCents,
  styleStepSchema,
  WIZARD_STEPS,
  type WizardStep,
} from "@/lib/schemas/wizard";
import { getOwnedProject, updateOwnedProject } from "@/lib/projects/queries";
import { canTransition } from "@/lib/projects/status";
import {
  buildSubmissionSnapshot,
  checkReadyForSubmission,
} from "@/lib/projects/submission";
import { applyTransition } from "@/lib/projects/transitions";
import type { Prisma } from "@/generated/prisma/client";

export interface WizardFormState {
  error: string | null;
  fieldErrors?: Record<string, string>;
}

const ok: WizardFormState = { error: null };

function collectFieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.join(".") || "_root";
    fieldErrors[key] ??= issue.message;
  }
  return fieldErrors;
}

// --- create -----------------------------------------------------------------

export async function createProjectAction(
  _prev: WizardFormState,
  formData: FormData,
): Promise<WizardFormState> {
  const user = await requireUser();
  const parsed = basicsStepSchema.safeParse({
    name: formData.get("name"),
    roomType: formData.get("roomType"),
  });
  if (!parsed.success) {
    return { error: null, fieldErrors: collectFieldErrors(parsed.error.issues) };
  }

  const project = await prisma.project.create({
    data: {
      ownerId: user.id,
      name: parsed.data.name,
      roomType: parsed.data.roomType,
    },
  });
  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      projectId: project.id,
      action: "project.created",
      detail: { roomType: parsed.data.roomType },
    },
  });
  log.info("project.created", { projectId: project.id });
  redirect(`/projects/${project.id}/edit/budget`);
}

// --- per-step save -----------------------------------------------------------

async function saveStep(
  projectId: string,
  step: WizardStep,
  formData: FormData,
): Promise<WizardFormState> {
  const user = await requireUser();
  const project = await getOwnedProject(projectId, user.id);
  if (!project || project.status !== "DRAFT") {
    return { error: "This project can no longer be edited." };
  }

  switch (step) {
    case "basics": {
      const parsed = basicsStepSchema.safeParse({
        name: formData.get("name"),
        roomType: formData.get("roomType"),
      });
      if (!parsed.success) {
        return {
          error: null,
          fieldErrors: collectFieldErrors(parsed.error.issues),
        };
      }
      await updateOwnedProject(projectId, user.id, parsed.data);
      return ok;
    }
    case "budget": {
      const parsed = budgetStepSchema.safeParse({
        budgetDollars: formData.get("budgetDollars"),
        currency: "USD",
      });
      if (!parsed.success) {
        return {
          error: null,
          fieldErrors: collectFieldErrors(parsed.error.issues),
        };
      }
      await updateOwnedProject(projectId, user.id, {
        budgetCents: dollarsToCents(parsed.data.budgetDollars),
        currency: parsed.data.currency,
      });
      return ok;
    }
    case "dimensions": {
      const parsed = dimensionsStepSchema.safeParse({
        roomWidthCm: formData.get("roomWidthCm"),
        roomLengthCm: formData.get("roomLengthCm"),
        roomHeightCm: formData.get("roomHeightCm"),
      });
      if (!parsed.success) {
        return {
          error: null,
          fieldErrors: collectFieldErrors(parsed.error.issues),
        };
      }
      await updateOwnedProject(projectId, user.id, parsed.data);
      return ok;
    }
    case "style": {
      const parsed = styleStepSchema.safeParse({
        styles: formData.getAll("styles"),
        colorPreferences: String(formData.get("colorPreferences") ?? "")
          .split(",")
          .map((c) => c.trim())
          .filter(Boolean),
      });
      if (!parsed.success) {
        return {
          error: null,
          fieldErrors: collectFieldErrors(parsed.error.issues),
        };
      }
      await updateOwnedProject(projectId, user.id, {
        styles: parsed.data.styles,
        colorPreferences: parsed.data.colorPreferences,
      });
      return ok;
    }
    case "details": {
      let retained: unknown;
      try {
        retained = JSON.parse(String(formData.get("retainedFurniture") ?? "[]"));
      } catch {
        return { error: "Retained furniture data was malformed." };
      }
      const parsed = detailsStepSchema.safeParse({
        restrictions: formData.getAll("restrictions"),
        priorities: formData.getAll("priorities"),
        retainedFurniture: retained,
        notes: String(formData.get("notes") ?? ""),
      });
      if (!parsed.success) {
        return {
          error: null,
          fieldErrors: collectFieldErrors(parsed.error.issues),
        };
      }
      await updateOwnedProject(projectId, user.id, {
        restrictions: parsed.data.restrictions,
        priorities: parsed.data.priorities,
        retainedFurniture: parsed.data.retainedFurniture,
        notes: parsed.data.notes || null,
      });
      return ok;
    }
    case "photos": // uploads go through the API routes, not this action
    case "review":
      return ok;
  }
}

export async function saveStepAction(
  projectId: string,
  step: WizardStep,
  advance: boolean,
  _prev: WizardFormState,
  formData: FormData,
): Promise<WizardFormState> {
  const result = await saveStep(projectId, step, formData);
  if (result.error || result.fieldErrors) return result;

  revalidatePath(`/projects/${projectId}/edit/${step}`);
  revalidatePath("/dashboard");
  if (advance) {
    const next = WIZARD_STEPS[WIZARD_STEPS.indexOf(step) + 1];
    redirect(`/projects/${projectId}/edit/${next ?? "review"}`);
  }
  return ok;
}

// --- submission -----------------------------------------------------------

export async function submitProjectAction(
  projectId: string,
): Promise<WizardFormState> {
  const user = await requireUser();
  const project = await getOwnedProject(projectId, user.id);
  if (!project) {
    return { error: "Project not found." };
  }
  if (project.status !== "DRAFT" && project.status !== "NEEDS_INFO") {
    return { error: "This project has already been submitted." };
  }

  const check = await checkReadyForSubmission(project);
  if (!check.ready) {
    return {
      error: `Not ready to submit yet — still missing: ${check.missing.join(", ")}.`,
    };
  }

  // Resubmission after NEEDS_INFO produces a new immutable version.
  const version =
    project.status === "NEEDS_INFO" ? project.version + 1 : project.version;
  const snapshot = await buildSubmissionSnapshot(project, version);

  // Snapshot lands first (harmless on a draft), so a SUBMITTED project can
  // never be observed without its immutable input snapshot.
  await prisma.project.update({
    where: { id: projectId },
    data: {
      version,
      submittedSnapshot: snapshot as Prisma.InputJsonValue,
      submittedAt: new Date(),
      needsInfoMessage: null,
    },
  });
  try {
    await applyTransition({
      projectId,
      to: "SUBMITTED",
      actor: "USER",
      actorUserId: user.id,
      detail: { version },
    });
  } catch {
    return { error: "The project status changed — reload and try again." };
  }
  log.info("project.submitted", { projectId, version });
  revalidatePath("/dashboard");
  redirect(`/projects/${projectId}`);
}

// --- archive (soft) -----------------------------------------------------------

export async function archiveProjectAction(projectId: string): Promise<void> {
  const user = await requireUser();
  const project = await getOwnedProject(projectId, user.id);
  if (!project) redirect("/dashboard");
  if (!canTransition(project.status, "ARCHIVED", "USER")) {
    redirect("/dashboard");
  }
  await prisma.project.updateMany({
    where: { id: projectId, ownerId: user.id },
    data: { status: "ARCHIVED" },
  });
  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      projectId,
      action: "project.status_changed",
      detail: { from: project.status, to: "ARCHIVED" },
    },
  });
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

// Completeness for the review step (server-computed, single source of truth).
export async function computeCompleteness(projectId: string) {
  const user = await requireUser();
  const project = await getOwnedProject(projectId, user.id);
  if (!project) return null;
  return projectCompleteness({
    name: project.name,
    roomType: project.roomType,
    budgetCents: project.budgetCents,
    roomWidthCm: project.roomWidthCm,
    roomLengthCm: project.roomLengthCm,
    roomHeightCm: project.roomHeightCm,
    styles: project.styles,
    priorities: project.priorities,
  });
}
