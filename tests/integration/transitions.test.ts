import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { InvalidTransitionError } from "@/lib/projects/status";
import {
  buildSubmissionSnapshot,
  checkReadyForSubmission,
} from "@/lib/projects/submission";
import { applyTransition } from "@/lib/projects/transitions";

async function makeUser(tag: string) {
  return prisma.user.create({
    data: { authId: `auth_${tag}`, email: `${tag}@example.com` },
  });
}

function completeProjectData(ownerId: string) {
  return {
    ownerId,
    name: "Complete room",
    roomType: "DORM_ROOM" as const,
    budgetCents: 30_000,
    roomWidthCm: 300,
    roomLengthCm: 400,
    roomHeightCm: 250,
    styles: ["JAPANDI" as const],
    priorities: ["BETTER_LIGHTING" as const],
    restrictions: ["NO_DRILLING" as const],
  };
}

beforeEach(async () => {
  await prisma.auditLog.deleteMany();
  await prisma.projectImage.deleteMany();
  await prisma.project.deleteMany();
  await prisma.user.deleteMany();
});

describe("applyTransition", () => {
  it("applies a legal transition and writes the audit log", async () => {
    const user = await makeUser("legal");
    const project = await prisma.project.create({
      data: { ownerId: user.id, name: "P", status: "SUBMITTED" },
    });
    const { project: updated, noop } = await applyTransition({
      projectId: project.id,
      to: "PROCESSING",
      actor: "SYSTEM",
    });
    expect(noop).toBe(false);
    expect(updated.status).toBe("PROCESSING");
    const audit = await prisma.auditLog.findFirst({
      where: { projectId: project.id, action: "project.status_changed" },
    });
    expect(audit?.detail).toMatchObject({
      from: "SUBMITTED",
      to: "PROCESSING",
      actor: "SYSTEM",
    });
  });

  it("rejects illegal transitions per actor", async () => {
    const user = await makeUser("illegal");
    const project = await prisma.project.create({
      data: { ownerId: user.id, name: "P", status: "NEEDS_REVIEW" },
    });
    await expect(
      applyTransition({ projectId: project.id, to: "APPROVED", actor: "USER" }),
    ).rejects.toThrow(InvalidTransitionError);
    await expect(
      applyTransition({ projectId: project.id, to: "DELIVERED", actor: "ADMIN" }),
    ).rejects.toThrow(InvalidTransitionError);
  });

  it("same-status transition is a retry-safe no-op without audit noise", async () => {
    const user = await makeUser("noop");
    const project = await prisma.project.create({
      data: { ownerId: user.id, name: "P", status: "PROCESSING" },
    });
    const { noop } = await applyTransition({
      projectId: project.id,
      to: "PROCESSING",
      actor: "SYSTEM",
    });
    expect(noop).toBe(true);
    expect(
      await prisma.auditLog.count({ where: { projectId: project.id } }),
    ).toBe(0);
  });

  it("concurrent identical transitions settle with exactly one audit entry", async () => {
    const user = await makeUser("race");
    const project = await prisma.project.create({
      data: { ownerId: user.id, name: "P", status: "SUBMITTED" },
    });
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        applyTransition({
          projectId: project.id,
          to: "PROCESSING",
          actor: "SYSTEM",
        }),
      ),
    );
    // Every attempt either succeeded or resolved as a no-op retry; the row
    // reached the target state exactly once.
    expect(results.some((r) => r.status === "fulfilled")).toBe(true);
    const final = await prisma.project.findUnique({
      where: { id: project.id },
    });
    expect(final?.status).toBe("PROCESSING");
    expect(
      await prisma.auditLog.count({
        where: { projectId: project.id, action: "project.status_changed" },
      }),
    ).toBe(1);
  });
});

describe("submission readiness and snapshot", () => {
  it("blocks submission without photos even when intake is complete", async () => {
    const user = await makeUser("nophoto");
    const project = await prisma.project.create({
      data: completeProjectData(user.id),
    });
    const check = await checkReadyForSubmission(project);
    expect(check.ready).toBe(false);
    expect(check.missing).toEqual(["photos"]);
  });

  it("captures an immutable snapshot that later edits cannot change", async () => {
    const user = await makeUser("snapshot");
    const project = await prisma.project.create({
      data: completeProjectData(user.id),
    });
    await prisma.projectImage.create({
      data: {
        projectId: project.id,
        status: "READY",
        objectKey: `projects/${project.id}/images/a/original.jpg`,
        mimeType: "image/jpeg",
        sizeBytes: 1234,
      },
    });

    const snapshot = await buildSubmissionSnapshot(project, 1);
    await prisma.project.update({
      where: { id: project.id },
      data: {
        submittedSnapshot: snapshot as Prisma.InputJsonValue,
        submittedAt: new Date(),
        status: "SUBMITTED",
      },
    });

    // Simulate a later NEEDS_INFO edit cycle mutating the live row.
    await prisma.project.update({
      where: { id: project.id },
      data: { budgetCents: 99_900, styles: ["DARK_AMBIENT"] },
    });

    const stored = await prisma.project.findUnique({
      where: { id: project.id },
    });
    const storedSnapshot = stored?.submittedSnapshot as {
      intake: { budgetCents: number; styles: string[] };
      images: { imageId: string }[];
      version: number;
    };
    expect(storedSnapshot.intake.budgetCents).toBe(30_000);
    expect(storedSnapshot.intake.styles).toEqual(["JAPANDI"]);
    expect(storedSnapshot.images).toHaveLength(1);
    expect(storedSnapshot.version).toBe(1);
  });

  it("snapshot validation fails on incomplete projects", async () => {
    const user = await makeUser("incomplete");
    const project = await prisma.project.create({
      data: { ownerId: user.id, name: "Missing everything" },
    });
    await expect(buildSubmissionSnapshot(project, 1)).rejects.toThrow();
  });
});
