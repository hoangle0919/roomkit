import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { requireAdmin } from "@/lib/auth/session";
import { toCatalogProduct } from "@/lib/catalog/mapper";
import { catalogIssues } from "@/lib/catalog/health";
import { prisma } from "@/lib/db";
import { PRODUCT_CATEGORIES } from "@/lib/domain/enums";
import { toggleProductActiveAction } from "./actions";

export const metadata: Metadata = { title: "Product catalog" };

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; issues?: string }>;
}) {
  const admin = await requireAdmin();
  const { category, issues: issuesFilter } = await searchParams;

  const products = await prisma.product.findMany({
    where: category
      ? { category: category as (typeof PRODUCT_CATEGORIES)[number] }
      : undefined,
    orderBy: [{ active: "desc" }, { category: "asc" }, { name: "asc" }],
  });

  const rows = products
    .map((product) => ({
      product,
      issues: catalogIssues(toCatalogProduct(product)),
    }))
    .filter((row) =>
      issuesFilter === "1"
        ? row.issues.some((i) => i.code !== "PLACEHOLDER_URL")
        : true,
    );

  return (
    <AppShell user={admin}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          Product catalog
          <span className="ml-3 text-base font-normal text-muted">
            {products.length} products
          </span>
        </h1>
        <Link
          href="/admin/products/new"
          className="rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-85"
        >
          Add product
        </Link>
      </div>

      <nav aria-label="Category filters" className="mt-6 flex flex-wrap gap-2">
        <Link
          href="/admin/products"
          className={`rounded-full px-3.5 py-1.5 text-xs transition-colors ${
            !category && issuesFilter !== "1"
              ? "bg-foreground text-background"
              : "border border-border text-muted hover:border-foreground"
          }`}
        >
          All
        </Link>
        <Link
          href="/admin/products?issues=1"
          className={`rounded-full px-3.5 py-1.5 text-xs transition-colors ${
            issuesFilter === "1"
              ? "bg-foreground text-background"
              : "border border-border text-danger hover:border-danger"
          }`}
        >
          Needs repair
        </Link>
        {PRODUCT_CATEGORIES.map((cat) => (
          <Link
            key={cat}
            href={`/admin/products?category=${cat}`}
            className={`rounded-full px-3.5 py-1.5 text-xs transition-colors ${
              category === cat
                ? "bg-foreground text-background"
                : "border border-border text-muted hover:border-foreground"
            }`}
          >
            {cat.replace(/_/g, " ").toLowerCase()}
          </Link>
        ))}
      </nav>

      <div className="mt-6 overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-border bg-surface text-left text-xs uppercase tracking-wide text-muted">
              <th className="px-4 py-3 font-medium">Product</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium">Price</th>
              <th className="px-4 py-3 font-medium">Stock</th>
              <th className="px-4 py-3 font-medium">Constraints</th>
              <th className="px-4 py-3 font-medium">Data health</th>
              <th className="px-4 py-3 font-medium" />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ product, issues }) => {
              const realIssues = issues.filter(
                (i) => i.code !== "PLACEHOLDER_URL",
              );
              const flags = [
                product.requiresDrilling ? "drill" : null,
                product.requiresAdhesive ? "adhesive" : null,
                product.isWallMounted ? "wall" : null,
                product.isFloorLamp ? "floor lamp" : null,
                product.outletsRequired > 0
                  ? `${product.outletsRequired} outlet${product.outletsRequired > 1 ? "s" : ""}`
                  : null,
              ].filter(Boolean);
              return (
                <tr
                  key={product.id}
                  className={`border-b border-border last:border-0 ${product.active ? "" : "opacity-50"}`}
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/products/${product.id}/edit`}
                      className="font-medium hover:underline"
                    >
                      {product.name}
                    </Link>
                    <span className="block text-xs text-muted">
                      {product.merchant}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted">
                    {product.category.replace(/_/g, " ").toLowerCase()}
                  </td>
                  <td className="px-4 py-3">
                    ${(product.priceCents / 100).toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {product.stockStatus.replace(/_/g, " ").toLowerCase()}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">
                    {flags.length > 0 ? flags.join(", ") : "renter-safe"}
                  </td>
                  <td className="px-4 py-3">
                    {realIssues.length === 0 ? (
                      <span className="text-xs text-success">ok</span>
                    ) : (
                      <span
                        className="cursor-help text-xs text-danger underline decoration-dotted"
                        title={realIssues.map((i) => i.message).join("\n")}
                      >
                        {realIssues.length} issue
                        {realIssues.length > 1 ? "s" : ""}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <form
                      action={toggleProductActiveAction.bind(null, product.id)}
                    >
                      <button
                        type="submit"
                        className="rounded-full border border-border px-3 py-1 text-xs text-muted transition-colors hover:border-foreground hover:text-foreground"
                      >
                        {product.active ? "Deactivate" : "Activate"}
                      </button>
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="mt-4 text-xs text-muted">
        Placeholder merchant URLs (.example domains) are tracked separately
        and must be replaced before beta launch.
      </p>
    </AppShell>
  );
}
