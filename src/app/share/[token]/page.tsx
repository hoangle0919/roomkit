// Public share page — no authentication, no session. Renders exclusively
// what the public serializer allows; original room photos and account data
// are structurally unreachable from here.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { trackEvent } from "@/lib/analytics";
import { resolveShareToken } from "@/lib/share";
import { mintSignedVisualizationPath } from "@/lib/storage/signed-plan-url";

export const metadata: Metadata = { title: "Shared room plan" };

function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export default async function SharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const plan = await resolveShareToken(token);
  if (!plan) notFound();
  trackEvent("share.viewed");

  return (
    <main className="flex-1">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-6 py-6">
        <Link
          href="/"
          className="font-display text-xl font-semibold tracking-tight"
        >
          ROOMKIT
        </Link>
        <span className="rounded-full border border-border px-3 py-1 text-xs text-muted">
          Shared plan
        </span>
      </header>

      <article className="mx-auto w-full max-w-3xl px-6 pb-20">
        <h1 className="font-display mt-4 text-4xl font-semibold tracking-tight">
          {plan.conceptTitle}
        </h1>
        <p className="mt-3 text-muted">{plan.summary}</p>

        {plan.visualizationPlanId ? (
          <figure className="mt-8">
            {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URL */}
            <img
              src={mintSignedVisualizationPath(plan.visualizationPlanId)}
              alt="AI concept visualization of the room (not an exact guarantee)"
              className="w-full rounded-xl border border-border"
            />
            <figcaption className="mt-2 text-xs text-muted">
              AI concept visualization — not an exact guarantee.
            </figcaption>
          </figure>
        ) : null}

        {plan.colorPalette.length > 0 ? (
          <section aria-label="Palette" className="mt-10">
            <h2 className="font-display text-xl font-semibold">Palette</h2>
            <div className="mt-3 flex flex-wrap gap-3">
              {plan.colorPalette.map((color) => (
                <div key={color.hex} className="flex items-center gap-2">
                  <span
                    className="h-8 w-8 rounded-full border border-border"
                    style={{ backgroundColor: color.hex }}
                    aria-hidden
                  />
                  <span className="text-sm">{color.name}</span>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section className="mt-10 grid gap-6 sm:grid-cols-2">
          {plan.lightingPlan ? (
            <div className="rounded-xl border border-border bg-surface p-5">
              <h2 className="font-display text-lg font-semibold">Lighting</h2>
              <p className="mt-2 text-sm leading-relaxed">{plan.lightingPlan}</p>
            </div>
          ) : null}
          {plan.layoutPlan ? (
            <div className="rounded-xl border border-border bg-surface p-5">
              <h2 className="font-display text-lg font-semibold">Layout</h2>
              <p className="mt-2 text-sm leading-relaxed">{plan.layoutPlan}</p>
            </div>
          ) : null}
        </section>

        <section aria-label="Shopping list" className="mt-10">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl font-semibold">
              Shopping list
            </h2>
            <p className="font-display text-2xl font-semibold">
              {money(plan.totalCents)}
            </p>
          </div>
          <ul className="mt-4 space-y-3">
            {plan.items.map((item) => (
              <li
                key={item.productId}
                className="rounded-xl border border-border bg-background p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{item.name}</p>
                    <p className="mt-0.5 text-sm text-muted">
                      {item.merchant}
                      {item.quantity > 1 ? ` · ×${item.quantity}` : ""}
                    </p>
                  </div>
                  <p className="font-medium">
                    {money(item.priceCents * item.quantity)}
                  </p>
                </div>
                {item.placement ? (
                  <p className="mt-2 text-sm">
                    <span className="text-muted">Where:</span> {item.placement}
                  </p>
                ) : null}
                <a
                  href={`/api/out/${item.productId}`}
                  target="_blank"
                  rel="noreferrer nofollow"
                  className="mt-2 inline-block text-xs text-muted underline hover:text-foreground"
                >
                  View at {item.merchant} ↗
                </a>
              </li>
            ))}
          </ul>
        </section>

        {plan.installation?.steps?.length ? (
          <section aria-label="Setup guide" className="mt-10">
            <h2 className="font-display text-xl font-semibold">Setup guide</h2>
            <ol className="mt-4 space-y-3">
              {plan.installation.steps.map((step) => (
                <li
                  key={step.order}
                  className="rounded-xl border border-border bg-surface p-4"
                >
                  <p className="font-medium">
                    <span className="font-mono text-sm text-accent">
                      {String(step.order).padStart(2, "0")}
                    </span>{" "}
                    {step.title}
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed">
                    {step.instructions}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        <footer className="mt-12 border-t border-border pt-6 text-xs text-muted">
          <p>
            Made with ROOMKIT — renter-safe room transformations.{" "}
            <Link href="/" className="underline">
              Make your own
            </Link>
          </p>
          <p className="mt-1">
            Prices captured when the plan was created. Concept images are AI
            visualizations — not an exact guarantee.
          </p>
        </footer>
      </article>
    </main>
  );
}
