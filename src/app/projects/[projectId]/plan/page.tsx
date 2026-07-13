import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import type { PlanTier } from "@/lib/domain/enums";
import { contextFromSnapshot, swapOptionsForItem } from "@/lib/plans/edit";
import type { InstallationPlan } from "@/lib/schemas/ai";
import { activeShareLink } from "@/lib/share";
import { mintSignedVisualizationPath } from "@/lib/storage/signed-plan-url";
import { FeedbackForm } from "./feedback-form";
import { OwnedToggle } from "./owned-toggle";
import { PrintButton } from "./print-button";
import { SharePanel } from "./share-panel";
import { SwapForm, type SwapOption } from "./swap-form";

export const metadata: Metadata = { title: "Your room plan" };

const TIER_LABELS: Record<PlanTier, string> = {
  STANDARD: "Your plan",
  LOWER_BUDGET: "Lower budget",
  UPGRADED: "Upgraded",
};

interface PlanContent {
  colorPalette?: { name: string; hex: string; role: string }[];
  lightingPlan?: string;
  layoutPlan?: string;
  warnings?: string[];
  narrative?: string;
  installation?: InstallationPlan;
  tierBudgetCents?: number;
}

function money(cents: number | null | undefined): string {
  return `$${(((cents ?? 0) as number) / 100).toFixed(2)}`;
}

export default async function PlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ tier?: string }>;
}) {
  const { projectId } = await params;
  const { tier: tierParam } = await searchParams;
  const user = await requireUser();

  const project = await prisma.project.findFirst({
    where: { id: projectId, deletedAt: null },
  });
  if (!project) notFound();
  const isOwner = project.ownerId === user.id;
  const isAdmin = user.role === "ADMIN";
  if (!isOwner && !isAdmin) notFound();
  if (
    isOwner &&
    !isAdmin &&
    project.status !== "APPROVED" &&
    project.status !== "DELIVERED"
  ) {
    // Not ready for the owner yet — the status page explains where it is.
    redirect(`/projects/${projectId}`);
  }

  const tier: PlanTier =
    tierParam === "LOWER_BUDGET" || tierParam === "UPGRADED"
      ? tierParam
      : "STANDARD";

  const [plans, history] = await Promise.all([
    prisma.roomPlan.findMany({
      where: {
        projectId,
        projectVersion: project.version,
        status: { in: ["PUBLISHED", "DRAFT", "SUPERSEDED"] },
      },
      orderBy: { planVersion: "desc" },
      include: {
        items: { include: { product: true }, orderBy: { sortOrder: "asc" } },
      },
    }),
    prisma.roomPlan.findMany({
      where: { projectId, projectVersion: project.version },
      orderBy: { planVersion: "desc" },
      select: {
        id: true,
        tier: true,
        planVersion: true,
        status: true,
        totalCents: true,
        createdAt: true,
      },
    }),
  ]);

  const availableTiers = [...new Set(plans.map((p) => p.tier))] as PlanTier[];
  const plan = plans.find(
    (p) => p.tier === tier && p.status !== "SUPERSEDED",
  );
  if (!plan) notFound();

  const content = (plan.content ?? {}) as PlanContent;
  const ctx = project.submittedSnapshot
    ? contextFromSnapshot(
        project.submittedSnapshot,
        content.tierBudgetCents ?? project.budgetCents ?? 0,
      )
    : null;

  const editable =
    (isOwner && (project.status === "APPROVED" || project.status === "DELIVERED")) ||
    (isAdmin &&
      ["NEEDS_REVIEW", "APPROVED", "DELIVERED"].includes(project.status));

  const swapOptions = new Map<string, SwapOption[]>();
  if (editable && ctx) {
    for (const item of plan.items) {
      const options = await swapOptionsForItem(plan, item, ctx);
      swapOptions.set(
        item.productId,
        options.map((o) => ({
          id: o.id,
          name: o.name,
          priceCents: o.priceCents,
          merchant: o.merchant,
        })),
      );
    }
  }

  const tierBudget = content.tierBudgetCents ?? project.budgetCents ?? 0;
  const tierHistory = history.filter((h) => h.tier === tier);
  const hasActiveShareLink =
    isOwner && (await activeShareLink(projectId)) !== null;

  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">
            {TIER_LABELS[tier]}
          </p>
          <PrintButton />
        </div>
        <h1 className="font-display mt-2 text-4xl font-semibold tracking-tight">
          {plan.conceptTitle}
        </h1>
        <p className="mt-3 text-muted">{plan.summary}</p>

        <nav aria-label="Plan versions" className="mt-6 flex flex-wrap gap-2">
          {availableTiers.map((t) => (
            <Link
              key={t}
              href={`/projects/${projectId}/plan?tier=${t}`}
              aria-current={t === tier ? "page" : undefined}
              className={`rounded-full px-4 py-1.5 text-sm transition-colors ${
                t === tier
                  ? "bg-foreground text-background"
                  : "border border-border text-muted hover:border-foreground hover:text-foreground"
              }`}
            >
              {TIER_LABELS[t]}
            </Link>
          ))}
        </nav>

        {plan.visualizationStatus === "SUCCEEDED" ? (
          <figure className="mt-8">
            {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URL */}
            <img
              src={mintSignedVisualizationPath(plan.id)}
              alt="AI concept visualization of your room (not an exact guarantee)"
              className="w-full rounded-xl border border-border"
            />
            <figcaption className="mt-2 text-xs text-muted">
              AI concept visualization — not an exact guarantee.
            </figcaption>
          </figure>
        ) : plan.visualizationStatus === "FAILED" ? (
          <p className="mt-8 rounded-lg border border-border bg-surface px-4 py-3 text-sm text-muted">
            The concept visualization couldn&apos;t be generated this time —
            your plan below is complete and unaffected.
          </p>
        ) : null}

        {content.colorPalette?.length ? (
          <section aria-label="Color palette" className="mt-10">
            <h2 className="font-display text-xl font-semibold">Palette</h2>
            <div className="mt-3 flex flex-wrap gap-3">
              {content.colorPalette.map((color) => (
                <div key={color.hex} className="flex items-center gap-2">
                  <span
                    className="h-8 w-8 rounded-full border border-border"
                    style={{ backgroundColor: color.hex }}
                    aria-hidden
                  />
                  <span className="text-sm">
                    {color.name}
                    <span className="ml-1 text-xs text-muted">
                      {color.role.toLowerCase()}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section aria-label="Plans" className="mt-10 grid gap-6 sm:grid-cols-2">
          {content.lightingPlan ? (
            <div className="rounded-xl border border-border bg-surface p-5">
              <h2 className="font-display text-lg font-semibold">Lighting</h2>
              <p className="mt-2 text-sm leading-relaxed">{content.lightingPlan}</p>
            </div>
          ) : null}
          {content.layoutPlan ? (
            <div className="rounded-xl border border-border bg-surface p-5">
              <h2 className="font-display text-lg font-semibold">Layout</h2>
              <p className="mt-2 text-sm leading-relaxed">{content.layoutPlan}</p>
            </div>
          ) : null}
        </section>

        {content.warnings?.length ? (
          <ul className="mt-6 space-y-1 rounded-lg border border-accent/40 bg-accent-soft/30 px-4 py-3 text-sm">
            {content.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        ) : null}

        <section aria-label="Shopping list" className="mt-10">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl font-semibold">
              Shopping list
            </h2>
            <p className="text-sm text-muted">
              <span className="font-display text-2xl font-semibold text-foreground">
                {money(plan.totalCents)}
              </span>{" "}
              of {money(tierBudget)} budget
              {(plan.remainingBudgetCents ?? 0) >= 0
                ? ` · ${money(plan.remainingBudgetCents)} left`
                : ""}
            </p>
          </div>

          <ul className="mt-4 space-y-3">
            {plan.items.map((item) => (
              <li
                key={item.id}
                className={`rounded-xl border border-border bg-background p-5 ${item.alreadyOwned ? "opacity-70" : ""}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {item.product.name}
                      <span
                        className={`ml-2 rounded-full px-2 py-0.5 text-xs ${
                          item.role === "ESSENTIAL"
                            ? "bg-surface-strong"
                            : "bg-surface text-muted"
                        }`}
                      >
                        {item.role.toLowerCase()}
                      </span>
                    </p>
                    <p className="mt-0.5 text-sm text-muted">
                      {item.product.merchant}
                      {item.product.widthCm && item.product.depthCm
                        ? ` · ${item.product.widthCm}×${item.product.depthCm}${item.product.heightCm ? `×${item.product.heightCm}` : ""} cm`
                        : ""}
                      {item.quantity > 1 ? ` · ×${item.quantity}` : ""}
                    </p>
                  </div>
                  <p className="whitespace-nowrap font-medium">
                    {item.alreadyOwned ? (
                      <s className="text-muted">{money(item.priceSnapshotCents)}</s>
                    ) : (
                      money(item.priceSnapshotCents * item.quantity)
                    )}
                  </p>
                </div>
                {item.placement ? (
                  <p className="mt-2 text-sm">
                    <span className="text-muted">Where:</span> {item.placement}
                  </p>
                ) : null}
                {item.rationale ? (
                  <p className="mt-1 text-sm text-muted">{item.rationale}</p>
                ) : null}
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  {editable ? (
                    <OwnedToggle
                      planId={plan.id}
                      productId={item.productId}
                      alreadyOwned={item.alreadyOwned}
                    />
                  ) : null}
                  <a
                    href={`/api/out/${item.productId}`}
                    target="_blank"
                    rel="noreferrer nofollow"
                    className="text-xs text-muted underline hover:text-foreground"
                  >
                    View at {item.product.merchant} ↗
                  </a>
                </div>
                {editable ? (
                  <SwapForm
                    planId={plan.id}
                    outProductId={item.productId}
                    options={swapOptions.get(item.productId) ?? []}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        {content.installation?.steps?.length ? (
          <section aria-label="Installation guide" className="mt-10">
            <h2 className="font-display text-xl font-semibold">
              Setup guide
              {content.installation.totalEstimatedMinutes ? (
                <span className="ml-2 text-sm font-normal text-muted">
                  ~{content.installation.totalEstimatedMinutes} min total
                </span>
              ) : null}
            </h2>
            <ol className="mt-4 space-y-3">
              {content.installation.steps.map((step) => (
                <li
                  key={step.order}
                  className="rounded-xl border border-border bg-surface p-4"
                >
                  <p className="font-medium">
                    <span className="font-mono text-sm text-accent">
                      {String(step.order).padStart(2, "0")}
                    </span>{" "}
                    {step.title}
                    {!step.renterSafe ? (
                      <span className="ml-2 rounded-full bg-danger/10 px-2 py-0.5 text-xs text-danger">
                        check your lease
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed">
                    {step.instructions}
                  </p>
                  {step.toolsNeeded.length > 0 ? (
                    <p className="mt-1 text-xs text-muted">
                      Tools: {step.toolsNeeded.join(", ")}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
            {content.installation.generalTips?.length ? (
              <ul className="mt-4 space-y-1 text-sm text-muted">
                {content.installation.generalTips.map((tip) => (
                  <li key={tip}>• {tip}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

        {tierHistory.length > 1 ? (
          <section aria-label="Version history" className="mt-10">
            <h2 className="font-display text-xl font-semibold">
              Version history
            </h2>
            <ol className="mt-3 space-y-1.5 text-sm">
              {tierHistory.map((version) => (
                <li
                  key={version.id}
                  className="flex items-center justify-between rounded-lg border border-border px-4 py-2"
                >
                  <span>
                    v{version.planVersion}
                    <span className="ml-2 text-xs text-muted">
                      {version.status.toLowerCase()}
                    </span>
                  </span>
                  <span className="text-muted">
                    {money(version.totalCents)} ·{" "}
                    {version.createdAt.toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {isOwner &&
        (project.status === "APPROVED" || project.status === "DELIVERED") ? (
          <>
            <SharePanel
              projectId={projectId}
              hasActiveLink={hasActiveShareLink}
            />
            <FeedbackForm projectId={projectId} />
          </>
        ) : null}

        <p className="mt-10 border-t border-border pt-6 text-xs text-muted">
          Prices were captured when this plan version was created and may
          differ at the merchant. Concept images are AI visualizations — not
          an exact guarantee.
        </p>
      </div>
    </AppShell>
  );
}
