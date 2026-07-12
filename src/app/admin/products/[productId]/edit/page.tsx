import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requireAdmin } from "@/lib/auth/session";
import { toCatalogProduct } from "@/lib/catalog/mapper";
import { catalogIssues } from "@/lib/catalog/health";
import { prisma } from "@/lib/db";
import { updateProductAction } from "../../actions";
import { ProductForm } from "../../product-form";

export const metadata: Metadata = { title: "Edit product" };

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ productId: string }>;
}) {
  const admin = await requireAdmin();
  const { productId } = await params;

  const [product, candidates] = await Promise.all([
    prisma.product.findUnique({
      where: { id: productId },
      include: { alternatives: { select: { alternativeId: true } } },
    }),
    prisma.product.findMany({
      where: { id: { not: productId } },
      orderBy: [{ category: "asc" }, { name: "asc" }],
      select: { id: true, name: true, category: true },
    }),
  ]);
  if (!product) notFound();

  const issues = catalogIssues(toCatalogProduct(product));
  const sameCategoryFirst = [...candidates].sort((a, b) =>
    a.category === product.category && b.category !== product.category
      ? -1
      : a.category !== product.category && b.category === product.category
        ? 1
        : 0,
  );

  return (
    <AppShell user={admin}>
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        Edit product
      </h1>
      {issues.length > 0 ? (
        <ul className="mt-4 space-y-1 rounded-lg border border-accent/40 bg-accent-soft/30 px-4 py-3 text-sm">
          {issues.map((issue) => (
            <li key={issue.code}>{issue.message}</li>
          ))}
        </ul>
      ) : null}
      <div className="mt-8">
        <ProductForm
          product={product}
          alternatives={product.alternatives.map((a) => a.alternativeId)}
          candidates={sameCategoryFirst}
          action={updateProductAction.bind(null, product.id)}
        />
      </div>
    </AppShell>
  );
}
