import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { requireAdmin } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { createProductAction } from "../actions";
import { ProductForm } from "../product-form";

export const metadata: Metadata = { title: "Add product" };

export default async function NewProductPage() {
  const admin = await requireAdmin();
  const candidates = await prisma.product.findMany({
    where: { active: true },
    orderBy: [{ category: "asc" }, { name: "asc" }],
    select: { id: true, name: true, category: true },
  });

  return (
    <AppShell user={admin}>
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        Add product
      </h1>
      <div className="mt-8">
        <ProductForm
          alternatives={[]}
          candidates={candidates}
          action={createProductAction}
        />
      </div>
    </AppShell>
  );
}
