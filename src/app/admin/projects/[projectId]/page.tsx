import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireAdmin } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import {
  PRIORITY_LABELS,
  RESTRICTION_LABELS,
  ROOM_TYPE_LABELS,
  STYLE_LABELS,
  type ProjectStatus,
} from "@/lib/domain/enums";
import { allowedTransitions } from "@/lib/projects/status";
import type { RetainedFurnitureInput } from "@/lib/schemas/project";
import { mintSignedImagePath } from "@/lib/storage/signed-url";
import { mintSignedVisualizationPath } from "@/lib/storage/signed-plan-url";
import { NoteForm } from "./note-form";
import { StatusControls } from "./status-controls";

export const metadata: Metadata = { title: "Review project" };

export default async function AdminProjectPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const admin = await requireAdmin();
  const { projectId } = await params;

  const project = await prisma.project.findFirst({
    where: { id: projectId, deletedAt: null },
    include: {
      owner: { select: { email: true, id: true } },
      images: {
        where: { deletedAt: null, status: "READY" },
        orderBy: { createdAt: "asc" },
        select: { id: true, pixelWidth: true, pixelHeight: true },
      },
      adminNotes: {
        orderBy: { createdAt: "desc" },
        include: { author: { select: { email: true } } },
      },
      auditLogs: {
        orderBy: { createdAt: "desc" },
        take: 30,
        include: { actor: { select: { email: true } } },
      },
    },
  });
  if (!project) notFound();

  const [generationRuns, plans] = await Promise.all([
    prisma.generationRun.findMany({
      where: { projectId: project.id, projectVersion: project.version },
      orderBy: { createdAt: "asc" },
    }),
    prisma.roomPlan.findMany({
      where: { projectId: project.id, projectVersion: project.version },
      orderBy: [{ tier: "asc" }, { planVersion: "desc" }],
      include: {
        items: {
          orderBy: { sortOrder: "asc" },
          include: { product: { select: { name: true } } },
        },
      },
    }),
  ]);

  const status = project.status as ProjectStatus;
  const allowed = allowedTransitions(status, "ADMIN");
  const retained = Array.isArray(project.retainedFurniture)
    ? (project.retainedFurniture as unknown as RetainedFurnitureInput[])
    : [];

  return (
    <AppShell user={admin}>
      <Link
        href="/admin/projects"
        className="text-sm text-muted underline hover:text-foreground"
      >
        ← Back to queue
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">
            {project.name}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {project.owner.email} · v{project.version}
            {project.submittedAt
              ? ` · submitted ${project.submittedAt.toLocaleString("en-US", {
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}`
              : " · not yet submitted"}
          </p>
        </div>
        <span className="rounded-full bg-surface-strong px-4 py-1.5 text-sm font-medium">
          {status.replace(/_/g, " ")}
        </span>
      </div>

      {project.needsInfoMessage && status === "NEEDS_INFO" ? (
        <p className="mt-4 rounded-lg border border-accent/40 bg-accent-soft/30 px-4 py-3 text-sm">
          Waiting on user: “{project.needsInfoMessage}”
        </p>
      ) : null}

      <div className="mt-6">
        <StatusControls projectId={project.id} allowed={allowed} />
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-[2fr_1fr]">
        <div>
          <section aria-label="Intake">
            <h2 className="font-display text-xl font-semibold">Intake</h2>
            <dl className="mt-4 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted">Room</dt>
                <dd>
                  {project.roomType ? ROOM_TYPE_LABELS[project.roomType] : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Budget</dt>
                <dd>
                  {project.budgetCents != null
                    ? `$${(project.budgetCents / 100).toFixed(2)} ${project.currency}`
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Dimensions (W × L × H)</dt>
                <dd>
                  {project.roomWidthCm && project.roomLengthCm && project.roomHeightCm
                    ? `${project.roomWidthCm} × ${project.roomLengthCm} × ${project.roomHeightCm} cm`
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
                <dt className="text-muted">Colors</dt>
                <dd>{project.colorPreferences.join(", ") || "No preference"}</dd>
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
                  {project.priorities
                    .map((p) => PRIORITY_LABELS[p])
                    .join(", ") || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Keeping</dt>
                <dd>
                  {retained.length > 0
                    ? retained
                        .map((r) => `${r.label}${r.slot ? ` (${r.slot})` : ""}`)
                        .join(", ")
                    : "Nothing listed"}
                </dd>
              </div>
            </dl>
            {project.notes ? (
              <p className="mt-4 rounded-lg border border-border bg-surface px-4 py-3 text-sm">
                <span className="font-medium">User notes:</span> {project.notes}
              </p>
            ) : null}
          </section>

          <section aria-label="Room photos" className="mt-10">
            <h2 className="font-display text-xl font-semibold">
              Room photos
              <span className="ml-2 text-sm font-normal text-muted">
                (signed access — links expire)
              </span>
            </h2>
            {project.images.length === 0 ? (
              <p className="mt-3 text-sm text-muted">No photos uploaded.</p>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {project.images.map((img) => (
                  <a
                    key={img.id}
                    href={mintSignedImagePath(img.id, "original")}
                    target="_blank"
                    rel="noreferrer"
                    className="group"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URLs */}
                    <img
                      src={mintSignedImagePath(img.id, "thumbnail")}
                      alt=""
                      className="aspect-square w-full rounded-lg border border-border object-cover transition-opacity group-hover:opacity-90"
                    />
                    <span className="mt-1 block text-xs text-muted">
                      {img.pixelWidth}×{img.pixelHeight} — open original
                    </span>
                  </a>
                ))}
              </div>
            )}
          </section>

          <section aria-label="Generation" className="mt-10">
            <h2 className="font-display text-xl font-semibold">
              Generation
              <span className="ml-2 text-sm font-normal text-muted">
                v{project.version}
              </span>
            </h2>
            {generationRuns.length === 0 ? (
              <p className="mt-3 rounded-lg border border-dashed border-border bg-surface px-4 py-6 text-sm text-muted">
                No generation runs yet — use “Start processing” to run the
                pipeline for this version. With mock providers this completes
                in seconds.
              </p>
            ) : (
              <ol className="mt-4 space-y-1.5 text-sm">
                {generationRuns.map((run) => (
                  <li
                    key={run.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-4 py-2.5"
                  >
                    <span className="font-mono text-xs">
                      {run.stage.toLowerCase().replace(/_/g, " ")}
                    </span>
                    <span className="flex items-center gap-3 text-xs text-muted">
                      <span>
                        {run.provider}
                        {run.model ? ` · ${run.model}` : ""}
                        {run.attemptCount > 1
                          ? ` · attempt ${run.attemptCount}`
                          : ""}
                      </span>
                      <span
                        className={
                          run.status === "SUCCEEDED"
                            ? "text-success"
                            : run.status === "FAILED"
                              ? "text-danger"
                              : ""
                        }
                      >
                        {run.status.toLowerCase()}
                      </span>
                    </span>
                    {run.error ? (
                      <span className="w-full text-xs text-danger">
                        {run.error}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}

            {plans.some((p) => p.visualizationStatus === "SUCCEEDED") ? (
              <div className="mt-6">
                <h3 className="text-sm font-medium">
                  Concept visualization
                  <span className="ml-2 font-normal text-muted">
                    AI concept visualization — not an exact guarantee ·{" "}
                    {plans.find((p) => p.visualizationStatus === "SUCCEEDED")
                      ?.visualizationProvider}
                  </span>
                </h3>
                {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URL */}
                <img
                  src={mintSignedVisualizationPath(
                    plans.find((p) => p.visualizationStatus === "SUCCEEDED")!
                      .id,
                  )}
                  alt="AI concept visualization of the room (not an exact guarantee)"
                  className="mt-2 max-h-96 rounded-xl border border-border"
                />
              </div>
            ) : plans.some((p) => p.visualizationStatus === "FAILED") ? (
              <p className="mt-6 rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
                Visualization render failed — the plan itself is intact.
                Regenerating from NEEDS REVIEW retries only the failed stage.
              </p>
            ) : null}

            {plans.length > 0 ? (
              <div className="mt-6 space-y-4">
                {plans.map((plan) => (
                  <details
                    key={plan.id}
                    className="rounded-xl border border-border bg-surface px-4 py-3"
                  >
                    <summary className="cursor-pointer text-sm font-medium">
                      {plan.tier.replace(/_/g, " ").toLowerCase()} plan · $
                      {((plan.totalCents ?? 0) / 100).toFixed(2)} ·{" "}
                      {plan.items.length} items · v{plan.planVersion}
                      <span className="ml-2 text-xs text-muted">
                        {plan.conceptTitle}
                      </span>
                    </summary>
                    <ul className="mt-3 space-y-2 text-sm">
                      {plan.items.map((item) => (
                        <li
                          key={item.id}
                          className="rounded-lg border border-border bg-background px-3 py-2"
                        >
                          <span className="flex items-center justify-between gap-2">
                            <span className="font-medium">
                              {item.product.name}
                            </span>
                            <span className="whitespace-nowrap text-xs text-muted">
                              ${(item.priceSnapshotCents / 100).toFixed(2)} ·{" "}
                              {item.role.toLowerCase()}
                            </span>
                          </span>
                          {item.placement ? (
                            <span className="mt-1 block text-xs text-muted">
                              {item.placement}
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
              </div>
            ) : null}
          </section>
        </div>

        <aside>
          <section aria-label="Internal notes">
            <h2 className="font-display text-xl font-semibold">
              Internal notes
            </h2>
            <NoteForm projectId={project.id} />
            <ul className="mt-4 space-y-3">
              {project.adminNotes.map((note) => (
                <li
                  key={note.id}
                  className="rounded-lg border border-border bg-surface px-4 py-3 text-sm"
                >
                  <p className="whitespace-pre-wrap">{note.body}</p>
                  <p className="mt-1.5 text-xs text-muted">
                    {note.author.email} ·{" "}
                    {note.createdAt.toLocaleString("en-US", {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </p>
                </li>
              ))}
            </ul>
          </section>

          <section aria-label="Audit log" className="mt-10">
            <h2 className="font-display text-xl font-semibold">Audit log</h2>
            <ol className="mt-4 space-y-2 text-xs">
              {project.auditLogs.map((entry) => {
                const detail = (entry.detail ?? {}) as {
                  from?: string;
                  to?: string;
                  message?: string;
                };
                return (
                  <li
                    key={entry.id}
                    className="rounded-lg border border-border px-3 py-2"
                  >
                    <span className="font-medium">{entry.action}</span>
                    {detail.from ? (
                      <span>
                        {" "}
                        {detail.from} → {detail.to}
                      </span>
                    ) : null}
                    {detail.message ? (
                      <span className="block text-muted">
                        “{detail.message}”
                      </span>
                    ) : null}
                    <span className="mt-0.5 block text-muted">
                      {entry.actor?.email ?? "system"} ·{" "}
                      {entry.createdAt.toLocaleString("en-US", {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>
        </aside>
      </div>
    </AppShell>
  );
}
