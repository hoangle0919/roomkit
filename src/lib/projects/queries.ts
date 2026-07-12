// Ownership-scoped project access. Every read of a project on behalf of a
// user goes through these helpers — the WHERE clause carries the ownerId,
// so changing an ID in the URL can only ever produce a 404
// (adversarial test 1).

import { prisma } from "@/lib/db";
import type { Prisma, Project } from "@/generated/prisma/client";

export async function getOwnedProject(
  projectId: string,
  ownerId: string,
): Promise<Project | null> {
  return prisma.project.findFirst({
    where: { id: projectId, ownerId, deletedAt: null },
  });
}

export async function listOwnedProjects(ownerId: string): Promise<Project[]> {
  return prisma.project.findMany({
    where: { ownerId, deletedAt: null, status: { not: "ARCHIVED" } },
    orderBy: { updatedAt: "desc" },
  });
}

export async function updateOwnedProject(
  projectId: string,
  ownerId: string,
  data: Prisma.ProjectUpdateManyMutationInput,
): Promise<Project | null> {
  // updateMany carries the ownership predicate; it can never touch another
  // user's row. Returns null when nothing matched. Editable states only:
  // drafts, and NEEDS_INFO cycles before resubmission.
  const result = await prisma.project.updateMany({
    where: {
      id: projectId,
      ownerId,
      deletedAt: null,
      status: { in: ["DRAFT", "NEEDS_INFO"] },
    },
    data,
  });
  if (result.count === 0) return null;
  return getOwnedProject(projectId, ownerId);
}
