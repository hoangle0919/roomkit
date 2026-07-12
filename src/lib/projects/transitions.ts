// Status-transition service: the only code path that changes
// Project.status. Enforces the state machine per actor, writes the audit
// log, and is safe under retries and concurrent requests via optimistic
// concurrency on the current status.

import { prisma } from "@/lib/db";
import { log } from "@/lib/log";
import type { Project } from "@/generated/prisma/client";
import type { ProjectStatus } from "@/lib/domain/enums";
import { assertTransition, type Actor } from "./status";

export class TransitionConflictError extends Error {
  constructor(projectId: string, to: ProjectStatus) {
    super(`Concurrent status change while moving project ${projectId} to ${to}`);
    this.name = "TransitionConflictError";
  }
}

export async function applyTransition(options: {
  projectId: string;
  to: ProjectStatus;
  actor: Actor;
  actorUserId?: string;
  detail?: Record<string, unknown>;
}): Promise<{ project: Project; noop: boolean }> {
  const { projectId, to, actor, actorUserId, detail } = options;

  const current = await prisma.project.findFirst({
    where: { id: projectId, deletedAt: null },
  });
  if (!current) throw new Error(`Project ${projectId} not found`);

  const { noop } = assertTransition(
    current.status as ProjectStatus,
    to,
    actor,
  );
  if (noop) return { project: current, noop: true };

  // Optimistic concurrency: the update only applies if the status is still
  // what we validated against. A racing transition makes count 0.
  const result = await prisma.project.updateMany({
    where: { id: projectId, status: current.status, deletedAt: null },
    data: { status: to },
  });
  if (result.count === 0) {
    const raced = await prisma.project.findFirst({ where: { id: projectId } });
    if (raced && raced.status === to) {
      // Someone else already completed the same transition — retry-safe.
      return { project: raced, noop: true };
    }
    throw new TransitionConflictError(projectId, to);
  }

  await prisma.auditLog.create({
    data: {
      actorId: actorUserId ?? null,
      projectId,
      action: "project.status_changed",
      detail: { from: current.status, to, actor, ...detail },
    },
  });
  log.info("project.status_changed", { projectId, from: current.status, to });

  const project = await prisma.project.findFirst({ where: { id: projectId } });
  return { project: project ?? current, noop: false };
}
