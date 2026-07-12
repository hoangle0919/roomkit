import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { requireAdmin } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import {
  PROJECT_STATUSES,
  ROOM_TYPE_LABELS,
  type ProjectStatus,
} from "@/lib/domain/enums";

export const metadata: Metadata = { title: "Review queue" };

const FILTERS: { key: string; label: string; statuses: ProjectStatus[] }[] = [
  {
    key: "inbox",
    label: "Inbox",
    statuses: ["SUBMITTED", "PROCESSING", "NEEDS_REVIEW"],
  },
  { key: "submitted", label: "Submitted", statuses: ["SUBMITTED"] },
  { key: "processing", label: "Processing", statuses: ["PROCESSING"] },
  { key: "needs-review", label: "Needs review", statuses: ["NEEDS_REVIEW"] },
  { key: "needs-info", label: "Waiting on user", statuses: ["NEEDS_INFO"] },
  { key: "approved", label: "Approved", statuses: ["APPROVED"] },
  { key: "delivered", label: "Delivered", statuses: ["DELIVERED"] },
  { key: "failed", label: "Failed", statuses: ["FAILED"] },
  { key: "all", label: "All", statuses: [...PROJECT_STATUSES] },
];

export default async function AdminQueuePage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const admin = await requireAdmin();
  const { filter: filterKey } = await searchParams;
  const filter =
    FILTERS.find((f) => f.key === (filterKey ?? "inbox")) ?? FILTERS[0];

  const [projects, counts] = await Promise.all([
    prisma.project.findMany({
      where: { deletedAt: null, status: { in: filter.statuses } },
      orderBy: [{ submittedAt: "asc" }, { updatedAt: "asc" }],
      take: 100,
      include: { owner: { select: { email: true } } },
    }),
    prisma.project.groupBy({
      by: ["status"],
      where: { deletedAt: null },
      _count: { _all: true },
    }),
  ]);
  const countByStatus = new Map(
    counts.map((c) => [c.status as ProjectStatus, c._count._all]),
  );
  const filterCount = (statuses: ProjectStatus[]) =>
    statuses.reduce((acc, s) => acc + (countByStatus.get(s) ?? 0), 0);

  return (
    <AppShell user={admin}>
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        Review queue
      </h1>

      <nav aria-label="Queue filters" className="mt-6 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/admin/projects?filter=${f.key}`}
            aria-current={f.key === filter.key ? "page" : undefined}
            className={`rounded-full px-4 py-1.5 text-sm transition-colors ${
              f.key === filter.key
                ? "bg-foreground text-background"
                : "border border-border text-muted hover:border-foreground hover:text-foreground"
            }`}
          >
            {f.label} · {filterCount(f.statuses)}
          </Link>
        ))}
      </nav>

      {projects.length === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-border bg-surface px-6 py-12 text-center text-sm text-muted">
          Nothing here right now.
        </p>
      ) : (
        <ul className="mt-6 space-y-2">
          {projects.map((project) => (
            <li key={project.id}>
              <Link
                href={`/admin/projects/${project.id}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background px-5 py-4 transition-colors hover:border-foreground"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {project.name}
                    <span className="ml-2 text-xs text-muted">
                      v{project.version}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-sm text-muted">
                    {project.owner.email}
                    {project.roomType
                      ? ` · ${ROOM_TYPE_LABELS[project.roomType]}`
                      : ""}
                    {project.budgetCents != null
                      ? ` · $${(project.budgetCents / 100).toFixed(0)}`
                      : ""}
                    {project.submittedAt
                      ? ` · submitted ${project.submittedAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
                      : ""}
                  </span>
                </span>
                <span className="rounded-full bg-surface-strong px-3 py-1 text-xs font-medium">
                  {project.status.replace(/_/g, " ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
