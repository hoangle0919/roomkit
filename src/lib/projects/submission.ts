// Submission readiness and the immutable input snapshot. The snapshot is
// what generation runs against — later draft edits (e.g. during a
// NEEDS_INFO cycle) never mutate an already-captured version.

import { prisma } from "@/lib/db";
import type { Project } from "@/generated/prisma/client";
import { projectCompleteness, projectSubmissionSchema } from "@/lib/schemas/project";

export interface SubmissionCheck {
  ready: boolean;
  missing: string[];
  photoCount: number;
}

export async function checkReadyForSubmission(
  project: Project,
): Promise<SubmissionCheck> {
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
  const photoCount = await prisma.projectImage.count({
    where: { projectId: project.id, deletedAt: null, status: "READY" },
  });
  const missing = [...completeness.missing];
  if (photoCount === 0) missing.push("photos");
  return { ready: missing.length === 0, missing, photoCount };
}

// Validates the project through the strict submission schema and captures
// the immutable snapshot, including the exact image set.
export async function buildSubmissionSnapshot(
  project: Project,
  version: number,
): Promise<Record<string, unknown>> {
  const intake = projectSubmissionSchema.parse({
    name: project.name,
    roomType: project.roomType,
    budgetCents: project.budgetCents,
    currency: project.currency,
    roomWidthCm: project.roomWidthCm,
    roomLengthCm: project.roomLengthCm,
    roomHeightCm: project.roomHeightCm,
    styles: project.styles,
    colorPreferences: project.colorPreferences,
    restrictions: project.restrictions,
    priorities: project.priorities,
    retainedFurniture: project.retainedFurniture,
    notes: project.notes,
  });
  const images = await prisma.projectImage.findMany({
    where: { projectId: project.id, deletedAt: null, status: "READY" },
    orderBy: { createdAt: "asc" },
    select: { id: true, objectKey: true, checksumSha256: true },
  });
  return {
    version,
    submittedAt: new Date().toISOString(),
    intake,
    images: images.map((img) => ({
      imageId: img.id,
      objectKey: img.objectKey,
      checksumSha256: img.checksumSha256,
    })),
  };
}
