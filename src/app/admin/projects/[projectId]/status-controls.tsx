"use client";

import { useActionState, useState } from "react";
import {
  adminTransitionAction,
  type AdminActionState,
} from "@/app/admin/actions";
import type { ProjectStatus } from "@/lib/domain/enums";

const ACTION_LABELS: Partial<Record<ProjectStatus, string>> = {
  PROCESSING: "Start processing",
  NEEDS_INFO: "Request more info",
  NEEDS_REVIEW: "Send to review",
  APPROVED: "Approve",
  DELIVERED: "Mark delivered",
  FAILED: "Mark failed",
  ARCHIVED: "Archive",
};

export function StatusControls({
  projectId,
  allowed,
}: {
  projectId: string;
  allowed: ProjectStatus[];
}) {
  const [state, formAction, pending] = useActionState(adminTransitionAction, {
    error: null,
  } as AdminActionState);
  const [needsInfoOpen, setNeedsInfoOpen] = useState(false);

  const direct = allowed.filter((s) => s !== "NEEDS_INFO");
  const canRequestInfo = allowed.includes("NEEDS_INFO");

  return (
    <div>
      {state.error ? (
        <p
          role="alert"
          className="mb-3 rounded-lg border border-danger/30 bg-danger/5 px-4 py-2.5 text-sm text-danger"
        >
          {state.error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {direct.map((to) => (
          <form key={to} action={formAction}>
            <input type="hidden" name="projectId" value={projectId} />
            <input type="hidden" name="to" value={to} />
            <button
              type="submit"
              disabled={pending}
              className={`rounded-full px-4 py-2 text-sm font-medium transition-opacity disabled:opacity-50 ${
                to === "APPROVED" || to === "DELIVERED"
                  ? "bg-foreground text-background hover:opacity-85"
                  : to === "FAILED" || to === "ARCHIVED"
                    ? "border border-border text-danger hover:border-danger"
                    : "border border-border hover:border-foreground"
              }`}
            >
              {ACTION_LABELS[to] ?? to}
            </button>
          </form>
        ))}
        {canRequestInfo ? (
          <button
            type="button"
            onClick={() => setNeedsInfoOpen((open) => !open)}
            className="rounded-full border border-border px-4 py-2 text-sm font-medium text-accent transition-colors hover:border-accent"
            aria-expanded={needsInfoOpen}
          >
            Request more info…
          </button>
        ) : null}
      </div>

      {needsInfoOpen && canRequestInfo ? (
        <form
          action={formAction}
          className="mt-3 rounded-xl border border-border bg-surface p-4"
        >
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="to" value="NEEDS_INFO" />
          <label
            htmlFor="needs-info-message"
            className="block text-sm font-medium"
          >
            What do you need from the user?
          </label>
          <textarea
            id="needs-info-message"
            name="message"
            rows={3}
            required
            maxLength={1000}
            placeholder="e.g. Your photos are quite dark — could you retake them with the lights on? Also confirm the ceiling height."
            className="mt-2 w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-foreground"
          />
          <button
            type="submit"
            disabled={pending}
            className="mt-3 rounded-full bg-foreground px-5 py-2 text-sm font-medium text-background transition-opacity hover:opacity-85 disabled:opacity-50"
          >
            {pending ? "Sending…" : "Send request"}
          </button>
        </form>
      ) : null}
    </div>
  );
}
