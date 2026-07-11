"use client";

import { useActionState } from "react";
import {
  createProjectAction,
  type WizardFormState,
} from "@/app/projects/actions";
import { BasicsFields } from "@/components/wizard/steps";

export function NewProjectForm() {
  const [state, formAction, pending] = useActionState(createProjectAction, {
    error: null,
  } as WizardFormState);

  return (
    <form action={formAction} className="space-y-8" noValidate>
      {state.error ? (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger"
        >
          {state.error}
        </p>
      ) : null}
      <BasicsFields fieldErrors={state.fieldErrors} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-full bg-foreground px-6 py-3 text-sm font-medium text-background transition-opacity hover:opacity-85 disabled:opacity-50"
      >
        {pending ? "Creating…" : "Create project"}
      </button>
    </form>
  );
}
