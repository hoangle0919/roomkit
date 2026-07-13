"use client";

import { useActionState } from "react";
import { feedbackAction } from "@/app/projects/[projectId]/sharing-actions";

export function FeedbackForm({ projectId }: { projectId: string }) {
  const bound = feedbackAction.bind(null, projectId);
  const [state, formAction, pending] = useActionState(bound, {
    error: null,
  } as { error: string | null; done?: boolean });

  if (state.done) {
    return (
      <p className="print-hidden mt-10 rounded-xl border border-success/30 bg-success/5 px-5 py-4 text-sm text-success">
        Thanks — your feedback helps shape the beta.
      </p>
    );
  }

  return (
    <form
      action={formAction}
      className="print-hidden mt-10 rounded-xl border border-border bg-surface p-5"
    >
      <h2 className="font-display text-lg font-semibold">
        How useful is this plan?
      </h2>
      <div
        role="radiogroup"
        aria-label="Rating from 1 to 5"
        className="mt-3 flex gap-2"
      >
        {[1, 2, 3, 4, 5].map((value) => (
          <label
            key={value}
            className="flex cursor-pointer items-center justify-center rounded-full border border-border px-4 py-2 text-sm transition-colors hover:border-foreground has-[:checked]:border-foreground has-[:checked]:bg-surface-strong"
          >
            <input
              type="radio"
              name="rating"
              value={value}
              required
              className="sr-only"
            />
            {value}
          </label>
        ))}
      </div>
      <textarea
        name="body"
        rows={2}
        maxLength={2000}
        placeholder="Anything we should know? (optional)"
        className="mt-3 w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-foreground"
      />
      {state.error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {state.error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="mt-3 rounded-full border border-border px-5 py-2 text-sm transition-colors hover:border-foreground disabled:opacity-50"
      >
        {pending ? "Sending…" : "Send feedback"}
      </button>
    </form>
  );
}
