import Link from "next/link";
import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { requireAdmin } from "@/lib/auth/session";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage() {
  const admin = await requireAdmin();
  const [userCount, productCount, inboxCount, waitingCount] =
    await Promise.all([
      prisma.user.count({ where: { deletedAt: null } }),
      prisma.product.count({ where: { active: true } }),
      prisma.project.count({
        where: {
          deletedAt: null,
          status: { in: ["SUBMITTED", "PROCESSING", "NEEDS_REVIEW"] },
        },
      }),
      prisma.project.count({
        where: { deletedAt: null, status: "NEEDS_INFO" },
      }),
    ]);

  return (
    <AppShell user={admin}>
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        Admin
      </h1>
      <dl className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/admin/projects"
          className="rounded-xl border border-border bg-surface px-6 py-5 transition-colors hover:border-foreground"
        >
          <dt className="text-sm text-muted">Review inbox</dt>
          <dd className="font-display mt-1 text-3xl font-semibold">
            {inboxCount}
          </dd>
        </Link>
        <Link
          href="/admin/projects?filter=needs-info"
          className="rounded-xl border border-border bg-surface px-6 py-5 transition-colors hover:border-foreground"
        >
          <dt className="text-sm text-muted">Waiting on users</dt>
          <dd className="font-display mt-1 text-3xl font-semibold">
            {waitingCount}
          </dd>
        </Link>
        <div className="rounded-xl border border-border bg-surface px-6 py-5">
          <dt className="text-sm text-muted">Registered users</dt>
          <dd className="font-display mt-1 text-3xl font-semibold">
            {userCount}
          </dd>
        </div>
        <div className="rounded-xl border border-border bg-surface px-6 py-5">
          <dt className="text-sm text-muted">Active products</dt>
          <dd className="font-display mt-1 text-3xl font-semibold">
            {productCount}
          </dd>
        </div>
      </dl>
      <p className="mt-8 rounded-lg border border-border px-4 py-3 text-sm text-muted">
        The product catalog editor arrives in Milestone 6; generation in
        Milestones 8–10.
      </p>
    </AppShell>
  );
}
