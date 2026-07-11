import Link from "next/link";

const steps = [
  {
    title: "Show us your real room",
    body: "Upload a few photos, your budget, and your rental limits — no drilling, no adhesive, shared room, whatever applies.",
  },
  {
    title: "Get a renter-safe plan",
    body: "A concept visualization of your actual room, a coordinated product bundle that respects every restriction, and exact placement instructions.",
  },
  {
    title: "Make it yours",
    body: "Swap products, mark what you already own, drop to a lower-budget version — the total updates and every change is re-checked against your constraints.",
  },
];

export default function Home() {
  return (
    <main className="flex-1">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-6">
        <span className="font-display text-xl font-semibold tracking-tight">
          ROOMKIT
        </span>
        <nav aria-label="Main">
          <Link
            href="/sign-in"
            className="rounded-full border border-border px-4 py-2 text-sm text-muted transition-colors hover:border-foreground hover:text-foreground"
          >
            Sign in
          </Link>
        </nav>
      </header>

      <section className="mx-auto w-full max-w-5xl px-6 pb-20 pt-16 sm:pt-24">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">
          Private beta
        </p>
        <h1 className="font-display mt-4 max-w-2xl text-4xl font-semibold leading-tight tracking-tight sm:text-6xl">
          Your room, transformed — within your budget and your lease.
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">
          ROOMKIT turns photos of your actual room into a realistic concept,
          a shoppable bundle, and step-by-step setup guidance. Built for
          students and renters: every recommendation is checked against your
          budget and rental restrictions before you ever see it.
        </p>
        <div className="mt-10 flex flex-wrap items-center gap-4">
          <Link
            href="/sign-up"
            className="rounded-full bg-foreground px-6 py-3 text-sm font-medium text-background transition-opacity hover:opacity-85"
          >
            Request beta access
          </Link>
          <span className="text-sm text-muted">
            Budgets from $75. No drilling required.
          </span>
        </div>
      </section>

      <section
        aria-label="How it works"
        className="border-t border-border bg-surface"
      >
        <div className="mx-auto grid w-full max-w-5xl gap-10 px-6 py-16 sm:grid-cols-3">
          {steps.map((step, i) => (
            <div key={step.title}>
              <span className="font-mono text-sm text-accent">0{i + 1}</span>
              <h2 className="font-display mt-2 text-xl font-semibold">
                {step.title}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-muted">
                {step.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      <footer className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 px-6 py-10 text-sm text-muted">
        <span>© {new Date().getFullYear()} ROOMKIT</span>
        <span>
          Concept images are AI visualizations — not an exact guarantee.
        </span>
      </footer>
    </main>
  );
}
