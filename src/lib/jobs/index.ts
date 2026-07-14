// PostgreSQL-backed durable jobs. One abstraction, two runners:
//  - inline (local/mock default): the job row is written first, then
//    executed synchronously — same durability record, no worker needed.
//  - worker: scripts/worker.ts polls with an optimistic claim; retries use
//    exponential backoff until maxAttempts, then the job fails terminally.
// Idempotency keys make duplicate enqueues harmless (adversarial test 14).

import { prisma } from "@/lib/db";
import { errorMonitor } from "@/lib/error-monitor";
import { serverEnv } from "@/lib/env";
import { log } from "@/lib/log";
import type { Job, Prisma } from "@/generated/prisma/client";

export type JobHandler = (job: Job) => Promise<Record<string, unknown> | void>;

const handlers = new Map<string, JobHandler>();

export function registerJobHandler(type: string, handler: JobHandler): void {
  handlers.set(type, handler);
}

export async function enqueueJob(options: {
  type: string;
  idempotencyKey: string;
  projectId?: string;
  payload: Record<string, unknown>;
  maxAttempts?: number;
  // Re-arm a job in a terminal state (FAILED retry, or SUCCEEDED
  // re-run/regenerate) with the same key. QUEUED/RUNNING jobs still
  // coalesce, so concurrent duplicate requests execute exactly once.
  retryTerminal?: boolean;
}): Promise<{ job: Job; duplicate: boolean }> {
  const existing = await prisma.job.findUnique({
    where: { idempotencyKey: options.idempotencyKey },
  });
  if (existing) {
    if (
      options.retryTerminal &&
      (existing.status === "FAILED" || existing.status === "SUCCEEDED")
    ) {
      await prisma.job.update({
        where: { id: existing.id },
        data: {
          status: "QUEUED",
          attemptCount: 0,
          runAfter: new Date(),
          lockedAt: null,
          lockedBy: null,
          completedAt: null,
        },
      });
      if (serverEnv().JOB_RUNNER === "inline") {
        await drainInline(existing.id);
      }
      const refreshed = await prisma.job.findUniqueOrThrow({
        where: { id: existing.id },
      });
      return { job: refreshed, duplicate: false };
    }
    return { job: existing, duplicate: true };
  }

  let job: Job;
  try {
    job = await prisma.job.create({
      data: {
        type: options.type,
        idempotencyKey: options.idempotencyKey,
        projectId: options.projectId,
        payload: options.payload as Prisma.InputJsonValue,
        maxAttempts: options.maxAttempts ?? 3,
      },
    });
  } catch {
    // Concurrent enqueue lost the unique race — fetch the winner.
    const raced = await prisma.job.findUnique({
      where: { idempotencyKey: options.idempotencyKey },
    });
    if (raced) return { job: raced, duplicate: true };
    throw new Error("Job enqueue failed");
  }

  if (serverEnv().JOB_RUNNER === "inline") {
    await drainInline(job.id);
    const finished = await prisma.job.findUniqueOrThrow({
      where: { id: job.id },
    });
    return { job: finished, duplicate: false };
  }
  return { job, duplicate: false };
}

// Inline mode drains retries immediately instead of waiting for a worker to
// pick up the backoff-scheduled attempt. Terminal failures throw.
async function drainInline(jobId: string): Promise<void> {
  for (;;) {
    await executeJob(jobId);
    const current = await prisma.job.findUniqueOrThrow({
      where: { id: jobId },
    });
    if (current.status !== "QUEUED") return;
    await prisma.job.update({
      where: { id: jobId },
      data: { runAfter: new Date() },
    });
  }
}

export async function executeJob(jobId: string): Promise<void> {
  // Optimistic claim: only one executor can flip QUEUED → RUNNING.
  const claimed = await prisma.job.updateMany({
    where: { id: jobId, status: "QUEUED", runAfter: { lte: new Date() } },
    data: {
      status: "RUNNING",
      lockedAt: new Date(),
      lockedBy: `pid-${process.pid}`,
      startedAt: new Date(),
      attemptCount: { increment: 1 },
    },
  });
  if (claimed.count === 0) return;

  const job = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });
  const handler = handlers.get(job.type);
  if (!handler) {
    await prisma.job.update({
      where: { id: jobId },
      data: {
        status: "FAILED",
        error: `No handler registered for job type ${job.type}`,
        completedAt: new Date(),
      },
    });
    return;
  }

  try {
    const result = await handler(job);
    await prisma.job.update({
      where: { id: jobId },
      data: {
        status: "SUCCEEDED",
        result: (result as Prisma.InputJsonValue | undefined) ?? undefined,
        error: null,
        completedAt: new Date(),
      },
    });
    log.info("job.succeeded", { jobId, type: job.type });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const terminal = job.attemptCount >= job.maxAttempts;
    await prisma.job.update({
      where: { id: jobId },
      data: terminal
        ? { status: "FAILED", error: message, completedAt: new Date() }
        : {
            status: "QUEUED",
            error: message,
            lockedAt: null,
            lockedBy: null,
            // Exponential backoff: 5s, 20s, 45s…
            runAfter: new Date(
              Date.now() + 5000 * job.attemptCount * job.attemptCount,
            ),
          },
    });
    log.error("job.failed", { jobId, type: job.type, terminal });
    if (terminal) {
      errorMonitor().captureException(error, { jobId, route: `job:${job.type}` });
    }
    if (terminal && serverEnv().JOB_RUNNER === "inline") {
      // Inline mode surfaces terminal failures to the caller.
      throw error;
    }
  }
}

// Worker-mode helper: claim and run the next due job. Returns false when
// the queue is empty.
export async function runNextJob(): Promise<boolean> {
  const candidate = await prisma.job.findFirst({
    where: { status: "QUEUED", runAfter: { lte: new Date() } },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!candidate) return false;
  await executeJob(candidate.id);
  return true;
}
