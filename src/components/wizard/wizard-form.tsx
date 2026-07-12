"use client";

// Wizard step form: owns the action state, renders progress, the fields for
// the current step, an error summary, and Back / Save controls. This is a
// client component so nothing non-serializable crosses the RSC boundary —
// the server page passes only data and a bound server action.

import Link from "next/link";
import { useActionState } from "react";
import type { WizardFormState } from "@/app/projects/actions";
import type { Project } from "@/generated/prisma/client";
import {
  WIZARD_STEP_TITLES,
  WIZARD_STEPS,
  type WizardStep,
} from "@/lib/schemas/wizard";
import {
  BasicsFields,
  BudgetFields,
  DetailsFields,
  DimensionsFields,
  StyleFields,
} from "./steps";

type EditableStep = Exclude<WizardStep, "review" | "photos">;

export function WizardForm({
  projectId,
  step,
  action,
  project,
}: {
  projectId: string;
  step: EditableStep;
  action: (
    prev: WizardFormState,
    formData: FormData,
  ) => Promise<WizardFormState>;
  project: Project;
}) {
  const [state, formAction, pending] = useActionState(action, {
    error: null,
  } as WizardFormState);

  const index = WIZARD_STEPS.indexOf(step);
  const back = index > 0 ? WIZARD_STEPS[index - 1] : null;

  let fields: React.ReactNode;
  switch (step) {
    case "basics":
      fields = <BasicsFields project={project} fieldErrors={state.fieldErrors} />;
      break;
    case "budget":
      fields = <BudgetFields project={project} fieldErrors={state.fieldErrors} />;
      break;
    case "dimensions":
      fields = (
        <DimensionsFields project={project} fieldErrors={state.fieldErrors} />
      );
      break;
    case "style":
      fields = <StyleFields project={project} fieldErrors={state.fieldErrors} />;
      break;
    case "details":
      fields = (
        <DetailsFields project={project} fieldErrors={state.fieldErrors} />
      );
      break;
  }

  return (
    <div>
      <nav aria-label="Wizard progress" className="mb-8">
        <ol className="flex flex-wrap items-center gap-2 text-xs">
          {WIZARD_STEPS.map((s, i) => (
            <li key={s} className="flex items-center gap-2">
              {i > 0 ? <span className="text-border">—</span> : null}
              <Link
                href={`/projects/${projectId}/edit/${s}`}
                aria-current={s === step ? "step" : undefined}
                className={`rounded-full px-3 py-1 transition-colors ${
                  s === step
                    ? "bg-foreground text-background"
                    : i < index
                      ? "text-foreground hover:bg-surface-strong"
                      : "text-muted hover:text-foreground"
                }`}
              >
                {WIZARD_STEP_TITLES[s]}
              </Link>
            </li>
          ))}
        </ol>
      </nav>

      <h1 className="font-display text-3xl font-semibold tracking-tight">
        {WIZARD_STEP_TITLES[step]}
      </h1>

      <form action={formAction} className="mt-8 space-y-8" noValidate>
        {state.error ? (
          <p
            role="alert"
            className="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger"
          >
            {state.error}
          </p>
        ) : null}

        {fields}

        <div className="flex items-center justify-between gap-4 border-t border-border pt-6">
          {back ? (
            <Link
              href={`/projects/${projectId}/edit/${back}`}
              className="rounded-full border border-border px-5 py-2.5 text-sm text-muted transition-colors hover:border-foreground hover:text-foreground"
            >
              Back
            </Link>
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={pending}
            className="rounded-full bg-foreground px-6 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-85 disabled:opacity-50"
          >
            {pending ? "Saving…" : "Save & continue"}
          </button>
        </div>
      </form>
    </div>
  );
}
