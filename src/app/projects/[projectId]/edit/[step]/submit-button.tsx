"use client";

import { useActionState } from "react";
import {
  submitProjectAction,
  type WizardFormState,
} from "@/app/projects/actions";

export function SubmitButton({
  projectId,
  ready,
  resubmission,
}: {
  projectId: string;
  ready: boolean;
  resubmission: boolean;
}) {
  const action = submitProjectAction.bind(null, projectId);
  const [state, formAction, pending] = useActionState(
    async () => action(),
    { error: null } as WizardFormState,
  );

  return (
    <form action={formAction} className="flex flex-col items-end gap-2">
      {state.error ? (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={!ready || pending}
        title={
          ready
            ? undefined
            : "Complete every step and add at least one photo first"
        }
        className="rounded-full bg-foreground px-6 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {pending
          ? "Submitting…"
          : resubmission
            ? "Resubmit for review"
            : "Submit for review"}
      </button>
    </form>
  );
}
