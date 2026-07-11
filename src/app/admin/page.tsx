import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { requireAdmin } from "@/lib/auth/session";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage() {
  const admin = await requireAdmin();
  const [userCount, productCount] = await Promise.all([
    prisma.user.count({ where: { deletedAt: null } }),
    prisma.product.count({ where: { active: true } }),
  ]);

  return (
    <AppShell user={admin}>
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        Admin
      </h1>
      <dl className="mt-8 grid gap-4 sm:grid-cols-2">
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
        The review queue and product catalog arrive in Milestones 5–6.
      </p>
    </AppShell>
  );
}
