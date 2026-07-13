import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/lib/auth/session";
import { ROOM_TYPE_LABELS, type ProjectStatus } from "@/lib/domain/enums";
import { listOwnedProjects } from "@/lib/projects/queries";
import { resumeStep } from "@/lib/projects/wizard-resume";
import { ConfirmDelete } from "@/components/confirm-delete";
import { deleteAccountAction } from "./actions";

export const metadata: Metadata = { title: "Your projects" };

const STATUS_LABELS: Record<ProjectStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  PROCESSING: "Processing",
  NEEDS_INFO: "Needs info",
  NEEDS_REVIEW: "In review",
  APPROVED: "Approved",
  DELIVERED: "Delivered",
  FAILED: "Failed",
  ARCHIVED: "Archived",
};

const STATUS_STYLES: Partial<Record<ProjectStatus, string>> = {
  DRAFT: "bg-surface-strong text-foreground",
  NEEDS_INFO: "bg-accent-soft text-accent",
  FAILED: "bg-danger/10 text-danger",
  DELIVERED: "bg-success/10 text-success",
};

export default async function DashboardPage() {
  const user = await requireUser();
  const projects = await listOwnedProjects(user.id);

  return (
    <AppShell user={user}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          Your projects
        </h1>
        <Link
          href="/projects/new"
          className="rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-85"
        >
          New project
        </Link>
      </div>

      {/* Account danger zone lives at the bottom of the dashboard. */}
      {projects.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-border bg-surface px-6 py-16 text-center">
          <p className="font-display text-lg font-medium">No projects yet</p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
            Start with your room type and budget — you can save a draft at
            any step and come back later.
          </p>
          <Link
            href="/projects/new"
            className="mt-6 inline-block rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-85"
          >
            Start your first project
          </Link>
        </div>
      ) : (
        <ul className="mt-8 space-y-3">
          {projects.map((project) => {
            const resume = resumeStep(project);
            const href =
              project.status === "DRAFT"
                ? `/projects/${project.id}/edit/${resume.step}`
                : `/projects/${project.id}`;
            const status = project.status as ProjectStatus;
            return (
              <li key={project.id}>
                <Link
                  href={href}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background px-5 py-4 transition-colors hover:border-foreground"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {project.name}
                    </span>
                    <span className="mt-0.5 block text-sm text-muted">
                      {project.roomType
                        ? ROOM_TYPE_LABELS[project.roomType]
                        : "Room type not set"}
                      {project.status === "DRAFT"
                        ? resume.complete
                          ? " · ready to review"
                          : ` · ${resume.missingCount} step${resume.missingCount === 1 ? "" : "s"} left`
                        : ""}
                    </span>
                  </span>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-medium ${
                      STATUS_STYLES[status] ?? "bg-surface-strong text-muted"
                    }`}
                  >
                    {STATUS_LABELS[status]}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <section aria-label="Account" className="mt-16 border-t border-border pt-8">
        <h2 className="font-display text-lg font-semibold">Account</h2>
        <p className="mt-1 max-w-md text-sm text-muted">
          Deleting your account permanently removes every project, photo, and
          plan — including files in storage.
        </p>
        <div className="mt-4">
          <ConfirmDelete
            label="Delete my account"
            confirmLabel="Delete account permanently"
            warning="This permanently deletes your account and all of your data. There is no way back."
            onDelete={deleteAccountAction}
          />
        </div>
      </section>
    </AppShell>
  );
}
