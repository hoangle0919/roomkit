// Project status state machine. Transitions are enforced here in application
// logic — the client can request an action, never set a status directly.

import type { ProjectStatus } from "@/lib/domain/enums";

export type Actor = "USER" | "ADMIN" | "SYSTEM";

interface TransitionRule {
  to: ProjectStatus;
  actors: Actor[];
}

const TRANSITIONS: Record<ProjectStatus, TransitionRule[]> = {
  DRAFT: [
    { to: "SUBMITTED", actors: ["USER"] },
    { to: "ARCHIVED", actors: ["USER", "ADMIN"] },
  ],
  SUBMITTED: [
    { to: "PROCESSING", actors: ["ADMIN", "SYSTEM"] },
    { to: "NEEDS_INFO", actors: ["ADMIN"] },
    { to: "ARCHIVED", actors: ["USER", "ADMIN"] },
  ],
  PROCESSING: [
    { to: "NEEDS_REVIEW", actors: ["SYSTEM"] },
    { to: "NEEDS_INFO", actors: ["ADMIN", "SYSTEM"] },
    { to: "FAILED", actors: ["SYSTEM"] },
  ],
  NEEDS_INFO: [
    { to: "SUBMITTED", actors: ["USER"] },
    { to: "ARCHIVED", actors: ["USER", "ADMIN"] },
  ],
  NEEDS_REVIEW: [
    { to: "APPROVED", actors: ["ADMIN"] },
    { to: "PROCESSING", actors: ["ADMIN"] }, // regenerate
    { to: "NEEDS_INFO", actors: ["ADMIN"] },
    { to: "FAILED", actors: ["ADMIN", "SYSTEM"] },
  ],
  APPROVED: [
    { to: "DELIVERED", actors: ["ADMIN", "SYSTEM"] },
    { to: "NEEDS_REVIEW", actors: ["ADMIN"] }, // re-open
    { to: "ARCHIVED", actors: ["ADMIN"] },
  ],
  DELIVERED: [
    { to: "NEEDS_REVIEW", actors: ["ADMIN"] }, // revision
    { to: "ARCHIVED", actors: ["USER", "ADMIN"] },
  ],
  FAILED: [
    { to: "PROCESSING", actors: ["ADMIN", "SYSTEM"] }, // retry
    { to: "NEEDS_INFO", actors: ["ADMIN"] },
    { to: "ARCHIVED", actors: ["USER", "ADMIN"] },
  ],
  ARCHIVED: [],
};

export function allowedTransitions(
  from: ProjectStatus,
  actor: Actor,
): ProjectStatus[] {
  return TRANSITIONS[from]
    .filter((rule) => rule.actors.includes(actor))
    .map((rule) => rule.to);
}

export function canTransition(
  from: ProjectStatus,
  to: ProjectStatus,
  actor: Actor,
): boolean {
  return TRANSITIONS[from].some(
    (rule) => rule.to === to && rule.actors.includes(actor),
  );
}

export class InvalidTransitionError extends Error {
  constructor(
    public readonly from: ProjectStatus,
    public readonly to: ProjectStatus,
    public readonly actor: Actor,
  ) {
    super(`${actor} may not transition a project from ${from} to ${to}`);
    this.name = "InvalidTransitionError";
  }
}

// Idempotent-friendly guard: transitioning to the current status is a no-op
// (retry-safe), any other unlisted transition throws.
export function assertTransition(
  from: ProjectStatus,
  to: ProjectStatus,
  actor: Actor,
): { noop: boolean } {
  if (from === to) return { noop: true };
  if (!canTransition(from, to, actor)) {
    throw new InvalidTransitionError(from, to, actor);
  }
  return { noop: false };
}
