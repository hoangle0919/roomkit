"use server";

// Admin server actions. Every action re-derives the admin from cookies +
// PostgreSQL via requireAdmin() — admin capability is never inferred from
// the client.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import type { ProjectStatus } from "@/lib/domain/enums";
import { PROJECT_STATUSES } from "@/lib/domain/enums";
import { log } from "@/lib/log";
import { enqueueGeneration } from "@/lib/pipeline/job";
import { canTransition } from "@/lib/projects/status";
import { applyTransition } from "@/lib/projects/transitions";

export interface AdminActionState {
  error: string | null;
  ok?: boolean;
}

const transitionSchema = z.object({
  projectId: z.string().min(1),
  to: z.enum(PROJECT_STATUSES),
  message: z.string().trim().max(1000).optional(),
});

export async function adminTransitionAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const admin = await requireAdmin();
  const parsed = transitionSchema.safeParse({
    projectId: formData.get("projectId"),
    to: formData.get("to"),
    message: formData.get("message") ?? undefined,
  });
  if (!parsed.success) {
    return { error: "Invalid transition request." };
  }
  const { projectId, to, message } = parsed.data;

  const project = await prisma.project.findFirst({
    where: { id: projectId, deletedAt: null },
  });
  if (!project) return { error: "Project not found." };

  if (!canTransition(project.status as ProjectStatus, to, "ADMIN")) {
    return {
      error: `Cannot move a ${project.status.replace(/_/g, " ")} project to ${to.replace(/_/g, " ")}.`,
    };
  }
  if (to === "NEEDS_INFO" && !message) {
    return { error: "Tell the user what you need from them." };
  }

  try {
    await applyTransition({
      projectId,
      to,
      actor: "ADMIN",
      actorUserId: admin.id,
      detail: message ? { message } : undefined,
    });
  } catch {
    return { error: "The status changed underneath you — reload and retry." };
  }

  if (to === "NEEDS_INFO") {
    await prisma.project.update({
      where: { id: projectId },
      data: { needsInfoMessage: message },
    });
  }

  // Moving into PROCESSING kicks off (or resumes) the generation pipeline.
  // Inline mode runs it synchronously; failures land the project in FAILED
  // with every stage recorded, so the admin sees exactly what broke.
  if (to === "PROCESSING") {
    try {
      await enqueueGeneration(projectId, project.version);
    } catch (error) {
      log.error("generation.failed", {
        projectId,
        message: error instanceof Error ? error.message : String(error),
      });
      revalidatePath(`/admin/projects/${projectId}`);
      return {
        error:
          "Generation failed — the project is marked FAILED and each stage's error is recorded below.",
      };
    }
  }

  // Approval publishes the current generation's plans; published versions
  // are immutable from here on (edits create new plan versions).
  if (to === "APPROVED") {
    await prisma.roomPlan.updateMany({
      where: {
        projectId,
        projectVersion: project.version,
        status: "DRAFT",
      },
      data: { status: "PUBLISHED", publishedAt: new Date() },
    });
  }

  log.info("admin.transition", { projectId, to });
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath("/admin/projects");
  revalidatePath("/admin");
  return { error: null, ok: true };
}

const noteSchema = z.object({
  projectId: z.string().min(1),
  body: z.string().trim().min(1, "Write something first").max(2000),
});

export async function addAdminNoteAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const admin = await requireAdmin();
  const parsed = noteSchema.safeParse({
    projectId: formData.get("projectId"),
    body: formData.get("body"),
  });
  if (!parsed.success) {
    return { error: "Notes must be 1–2000 characters." };
  }
  const project = await prisma.project.findFirst({
    where: { id: parsed.data.projectId, deletedAt: null },
    select: { id: true },
  });
  if (!project) return { error: "Project not found." };

  await prisma.adminNote.create({
    data: {
      projectId: parsed.data.projectId,
      authorId: admin.id,
      body: parsed.data.body,
    },
  });
  revalidatePath(`/admin/projects/${parsed.data.projectId}`);
  return { error: null, ok: true };
}
