import Link from "next/link";
import { archiveProjectAction } from "@/app/projects/actions";
import type { Project } from "@/generated/prisma/client";
import {
  PRIORITY_LABELS,
  RESTRICTION_LABELS,
  ROOM_TYPE_LABELS,
  STYLE_LABELS,
} from "@/lib/domain/enums";
import type { RetainedFurnitureInput } from "@/lib/schemas/project";
import type { WizardStep } from "@/lib/schemas/wizard";

const MISSING_TO_STEP: Record<string, WizardStep> = {
  name: "basics",
  roomType: "basics",
  budget: "budget",
  dimensions: "dimensions",
  styles: "style",
  priorities: "details",
};

const MISSING_LABELS: Record<string, string> = {
  name: "Project name",
  roomType: "Room type",
  budget: "Budget",
  dimensions: "Room dimensions",
  styles: "Style selection",
  priorities: "Priorities",
};

function formatMoney(cents: number | null): string {
  return cents == null ? "—" : `$${(cents / 100).toFixed(2)}`;
}

export function ReviewStep({
  project,
  completeness,
  photoCount,
}: {
  project: Project;
  completeness: { complete: boolean; missing: string[] };
  photoCount: number;
}) {
  const retained = Array.isArray(project.retainedFurniture)
    ? (project.retainedFurniture as unknown as RetainedFurnitureInput[])
    : [];
  const archive = archiveProjectAction.bind(null, project.id);

  const rows: { label: string; value: string; step: WizardStep }[] = [
    { label: "Name", value: project.name, step: "basics" },
    {
      label: "Room type",
      value: project.roomType ? ROOM_TYPE_LABELS[project.roomType] : "—",
      step: "basics",
    },
    {
      label: "Budget",
      value: formatMoney(project.budgetCents),
      step: "budget",
    },
    {
      label: "Dimensions",
      value:
        project.roomWidthCm && project.roomLengthCm && project.roomHeightCm
          ? `${project.roomWidthCm} × ${project.roomLengthCm} cm, ${project.roomHeightCm} cm ceiling`
          : "—",
      step: "dimensions",
    },
    {
      label: "Styles",
      value:
        project.styles.length > 0
          ? project.styles.map((s) => STYLE_LABELS[s]).join(", ")
          : "—",
      step: "style",
    },
    {
      label: "Colors",
      value:
        project.colorPreferences.length > 0
          ? project.colorPreferences.join(", ")
          : "No preference",
      step: "style",
    },
    {
      label: "Restrictions",
      value:
        project.restrictions.length > 0
          ? project.restrictions.map((r) => RESTRICTION_LABELS[r]).join(", ")
          : "None",
      step: "details",
    },
    {
      label: "Priorities",
      value:
        project.priorities.length > 0
          ? project.priorities.map((p) => PRIORITY_LABELS[p]).join(", ")
          : "—",
      step: "details",
    },
    {
      label: "Keeping",
      value:
        retained.length > 0
          ? retained.map((r) => r.label).join(", ")
          : "Nothing listed",
      step: "details",
    },
    {
      label: "Notes",
      value: project.notes || "—",
      step: "details",
    },
    {
      label: "Photos",
      value:
        photoCount > 0
          ? `${photoCount} photo${photoCount === 1 ? "" : "s"} uploaded`
          : "None yet — needed before submission",
      step: "photos",
    },
  ];

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        Review your project
      </h1>

      {completeness.complete ? (
        <p className="mt-4 rounded-lg border border-success/30 bg-success/5 px-4 py-3 text-sm text-success">
          {photoCount > 0
            ? "Everything we need is here. Submission opens in Milestone 4."
            : "Everything we need is here — add at least one room photo, then submission opens in Milestone 4."}
        </p>
      ) : (
        <div className="mt-4 rounded-lg border border-accent/40 bg-accent-soft/30 px-4 py-3 text-sm">
          <p className="font-medium">Still missing:</p>
          <ul className="mt-2 space-y-1">
            {completeness.missing.map((key) => (
              <li key={key}>
                <Link
                  href={`/projects/${project.id}/edit/${MISSING_TO_STEP[key] ?? "basics"}`}
                  className="underline"
                >
                  {MISSING_LABELS[key] ?? key}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <dl className="mt-8 divide-y divide-border rounded-xl border border-border">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-start justify-between gap-4 px-5 py-3.5"
          >
            <dt className="text-sm text-muted">{row.label}</dt>
            <dd className="flex items-start gap-3 text-right text-sm">
              <span className="max-w-xs break-words">{row.value}</span>
              <Link
                href={`/projects/${project.id}/edit/${row.step}`}
                className="whitespace-nowrap text-xs text-muted underline hover:text-foreground"
                aria-label={`Edit ${row.label}`}
              >
                Edit
              </Link>
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
        <form action={archive}>
          <button
            type="submit"
            className="rounded-full border border-border px-5 py-2.5 text-sm text-muted transition-colors hover:border-danger hover:text-danger"
          >
            Archive project
          </button>
        </form>
        <button
          type="button"
          disabled
          title="Photo upload and submission arrive in Milestones 3–4"
          className="cursor-not-allowed rounded-full bg-foreground/40 px-6 py-2.5 text-sm font-medium text-background"
        >
          Submit — coming in Milestone 4
        </button>
      </div>
    </div>
  );
}
