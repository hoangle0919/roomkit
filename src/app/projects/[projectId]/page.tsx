import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import {
  PRIORITY_LABELS,
  RESTRICTION_LABELS,
  ROOM_TYPE_LABELS,
  STYLE_LABELS,
  type ProjectStatus,
} from "@/lib/domain/enums";
import { getOwnedProject } from "@/lib/projects/queries";
import { mintSignedImagePath } from "@/lib/storage/signed-url";
import { ConfirmDelete } from "@/components/confirm-delete";
import { deleteProjectAction } from "./sharing-actions";

export const metadata: Metadata = { title: "Project status" };

const STATUS_EXPLANATIONS: Record<ProjectStatus, string> = {
  DRAFT: "Still editable — finish the wizard and submit when ready.",
  SUBMITTED:
    "Received. A reviewer will pick it up shortly; you'll see progress here.",
  PROCESSING: "Your plan is being generated and checked.",
  NEEDS_INFO:
    "We need a little more from you — see the note below, update your project, and resubmit.",
  NEEDS_REVIEW: "A human reviewer is checking your plan before it ships.",
  APPROVED: "Approved! Delivery is being prepared.",
  DELIVERED: "Your plan is ready.",
  FAILED:
    "Something went wrong on our side. We're on it — no action needed from you.",
  ARCHIVED: "This project is archived.",
};

export default async function ProjectStatusPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const user = await requireUser();
  const project = await getOwnedProject(projectId, user.id);
  if (!project) notFound();

  const status = project.status as ProjectStatus;
  const editable = status === "DRAFT" || status === "NEEDS_INFO";
  const deleteProject = deleteProjectAction.bind(null, project.id);

  const [images, history] = await Promise.all([
    prisma.projectImage.findMany({
      where: { projectId: project.id, deletedAt: null, status: "READY" },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    }),
    prisma.auditLog.findMany({
      where: {
        projectId: project.id,
        action: { in: ["project.created", "project.status_changed"] },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-2xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-semibold tracking-tight">
              {project.name}
            </h1>
            <p className="mt-1 text-sm text-muted">
              {project.roomType ? ROOM_TYPE_LABELS[project.roomType] : ""}
              {project.budgetCents != null
                ? ` · $${(project.budgetCents / 100).toFixed(2)} budget`
                : ""}
              {` · v${project.version}`}
            </p>
          </div>
          <span className="rounded-full bg-surface-strong px-4 py-1.5 text-sm font-medium">
            {status.replace(/_/g, " ")}
          </span>
        </div>

        <p className="mt-6 rounded-lg border border-border bg-surface px-4 py-3 text-sm">
          {STATUS_EXPLANATIONS[status]}
        </p>

        {status === "NEEDS_INFO" && project.needsInfoMessage ? (
          <p className="mt-3 rounded-lg border border-accent/40 bg-accent-soft/30 px-4 py-3 text-sm">
            <span className="font-medium">From your reviewer:</span>{" "}
            {project.needsInfoMessage}
          </p>
        ) : null}

        {editable ? (
          <Link
            href={`/projects/${project.id}/edit/${status === "NEEDS_INFO" ? "review" : "basics"}`}
            className="mt-4 inline-block rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-85"
          >
            {status === "NEEDS_INFO" ? "Update & resubmit" : "Continue editing"}
          </Link>
        ) : null}

        {status === "APPROVED" || status === "DELIVERED" ? (
          <Link
            href={`/projects/${project.id}/plan`}
            className="mt-4 inline-block rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-85"
          >
            View your room plan
          </Link>
        ) : null}

        <section aria-label="Project summary" className="mt-10">
          <h2 className="font-display text-xl font-semibold">Summary</h2>
          <dl className="mt-4 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted">Dimensions</dt>
              <dd>
                {project.roomWidthCm && project.roomLengthCm && project.roomHeightCm
                  ? `${project.roomWidthCm} × ${project.roomLengthCm} cm, ${project.roomHeightCm} cm ceiling`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Styles</dt>
              <dd>
                {project.styles.map((s) => STYLE_LABELS[s]).join(", ") || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Restrictions</dt>
              <dd>
                {project.restrictions
                  .map((r) => RESTRICTION_LABELS[r])
                  .join(", ") || "None"}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Priorities</dt>
              <dd>
                {project.priorities.map((p) => PRIORITY_LABELS[p]).join(", ") ||
                  "—"}
              </dd>
            </div>
          </dl>
        </section>

        {images.length > 0 ? (
          <section aria-label="Room photos" className="mt-10">
            <h2 className="font-display text-xl font-semibold">
              Room photos
            </h2>
            <div className="mt-4 flex flex-wrap gap-3">
              {images.map((img) => (
                // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URLs
                <img
                  key={img.id}
                  src={mintSignedImagePath(img.id, "thumbnail")}
                  alt=""
                  className="h-24 w-24 rounded-lg border border-border object-cover"
                />
              ))}
            </div>
          </section>
        ) : null}

        <section aria-label="Danger zone" className="mt-10">
          <ConfirmDelete
            label="Delete project"
            confirmLabel="Delete project permanently"
            warning="This permanently deletes the project, its photos, and every generated plan — including files in storage. This cannot be undone."
            onDelete={deleteProject}
          />
        </section>

        <section aria-label="History" className="mt-10">
          <h2 className="font-display text-xl font-semibold">History</h2>
          <ol className="mt-4 space-y-2 text-sm">
            {history.map((entry) => {
              const detail = (entry.detail ?? {}) as {
                from?: string;
                to?: string;
              };
              return (
                <li
                  key={entry.id}
                  className="flex items-baseline justify-between gap-4 rounded-lg border border-border px-4 py-2.5"
                >
                  <span>
                    {entry.action === "project.created"
                      ? "Project created"
                      : `${(detail.from ?? "").replace(/_/g, " ")} → ${(detail.to ?? "").replace(/_/g, " ")}`}
                  </span>
                  <time
                    dateTime={entry.createdAt.toISOString()}
                    className="whitespace-nowrap text-xs text-muted"
                  >
                    {entry.createdAt.toLocaleString("en-US", {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </time>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </AppShell>
  );
}
