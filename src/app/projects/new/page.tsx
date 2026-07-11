import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/lib/auth/session";
import { NewProjectForm } from "./new-project-form";

export const metadata: Metadata = { title: "New project" };

export default async function NewProjectPage() {
  const user = await requireUser();
  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-2xl">
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          Start a new project
        </h1>
        <p className="mt-2 text-sm text-muted">
          Name it and tell us what kind of room we&apos;re working with —
          everything else comes step by step.
        </p>
        <div className="mt-8">
          <NewProjectForm />
        </div>
      </div>
    </AppShell>
  );
}
