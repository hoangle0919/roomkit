import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Your projects" };

export default async function DashboardPage() {
  const user = await requireUser();

  return (
    <AppShell user={user}>
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        Your projects
      </h1>
      <div className="mt-8 rounded-xl border border-dashed border-border bg-surface px-6 py-16 text-center">
        <p className="font-display text-lg font-medium">No projects yet</p>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
          Project creation arrives in the next milestone. You&apos;ll start
          with your room type, budget, and rental restrictions.
        </p>
      </div>
    </AppShell>
  );
}
