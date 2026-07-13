"use server";

// Sharing, feedback, and project deletion actions — all ownership-checked
// on every call.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { trackEvent } from "@/lib/analytics";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { deleteProjectDeep } from "@/lib/deletion";
import { getOwnedProject } from "@/lib/projects/queries";
import { createShareLink, revokeShareLinks } from "@/lib/share";

export interface ShareState {
  error: string | null;
  // Raw token — surfaced exactly once, immediately after creation.
  createdToken?: string;
}

export async function createShareAction(
  projectId: string,
): Promise<ShareState> {
  const user = await requireUser();
  const project = await getOwnedProject(projectId, user.id);
  if (!project) return { error: "Project not found." };
  if (project.status !== "APPROVED" && project.status !== "DELIVERED") {
    return { error: "Only approved plans can be shared." };
  }
  // One active link at a time: creating a new one revokes the old.
  await revokeShareLinks(projectId);
  const { token } = await createShareLink(projectId);
  await prisma.auditLog.create({
    data: { actorId: user.id, projectId, action: "share.created" },
  });
  trackEvent("share.created", { projectId });
  revalidatePath(`/projects/${projectId}/plan`);
  return { error: null, createdToken: token };
}

export async function revokeShareAction(
  projectId: string,
): Promise<ShareState> {
  const user = await requireUser();
  const project = await getOwnedProject(projectId, user.id);
  if (!project) return { error: "Project not found." };
  const count = await revokeShareLinks(projectId);
  if (count > 0) {
    await prisma.auditLog.create({
      data: { actorId: user.id, projectId, action: "share.revoked" },
    });
    trackEvent("share.revoked", { projectId });
  }
  revalidatePath(`/projects/${projectId}/plan`);
  return { error: null };
}

const feedbackSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  body: z.string().trim().max(2000).optional(),
});

export async function feedbackAction(
  projectId: string,
  _prev: { error: string | null; done?: boolean },
  formData: FormData,
): Promise<{ error: string | null; done?: boolean }> {
  const user = await requireUser();
  const project = await getOwnedProject(projectId, user.id);
  if (!project) return { error: "Project not found." };

  const parsed = feedbackSchema.safeParse({
    rating: formData.get("rating"),
    body: formData.get("body") || undefined,
  });
  if (!parsed.success) return { error: "Pick a rating from 1 to 5." };

  await prisma.feedback.create({
    data: {
      userId: user.id,
      projectId,
      rating: parsed.data.rating,
      body: parsed.data.body ?? null,
    },
  });
  trackEvent("feedback.submitted", { projectId, rating: parsed.data.rating });
  return { error: null, done: true };
}

export async function deleteProjectAction(projectId: string): Promise<void> {
  const user = await requireUser();
  const project = await getOwnedProject(projectId, user.id);
  if (!project) redirect("/dashboard");

  await deleteProjectDeep(projectId);
  trackEvent("project.deleted", { projectId });
  revalidatePath("/dashboard");
  redirect("/dashboard");
}
