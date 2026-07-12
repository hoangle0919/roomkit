"use server";

// Admin catalog mutations. Input crosses the boundary as FormData, is
// normalized into the productInputSchema shape, and is Zod-validated before
// any write. Alternative links are validated to exist and never self-refer.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { log } from "@/lib/log";
import { productInputSchema } from "@/lib/schemas/product";

export interface ProductFormState {
  error: string | null;
  fieldErrors?: Record<string, string>;
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function numberOrNull(value: FormDataEntryValue | null): number | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseProductForm(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const providedSlug = String(formData.get("slug") ?? "").trim();
  const priceDollars = numberOrNull(formData.get("priceDollars"));
  return productInputSchema.safeParse({
    slug: providedSlug || slugify(name),
    name,
    active: formData.get("active") === "on",
    category: formData.get("category"),
    installationType: formData.get("installationType"),
    priceCents:
      priceDollars === null ? null : Math.round(priceDollars * 100),
    currency: "USD",
    widthCm: numberOrNull(formData.get("widthCm")),
    depthCm: numberOrNull(formData.get("depthCm")),
    heightCm: numberOrNull(formData.get("heightCm")),
    styleTags: formData.getAll("styleTags"),
    roomTags: formData.getAll("roomTags"),
    functionTags: formData.getAll("functionTags"),
    colorTags: String(formData.get("colorTags") ?? "")
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean),
    requiresDrilling: formData.get("requiresDrilling") === "on",
    requiresAdhesive: formData.get("requiresAdhesive") === "on",
    isWallMounted: formData.get("isWallMounted") === "on",
    isFloorLamp: formData.get("isFloorLamp") === "on",
    outletsRequired: numberOrNull(formData.get("outletsRequired")) ?? 0,
    furnitureSlot: String(formData.get("furnitureSlot") ?? "") || null,
    stockStatus: formData.get("stockStatus"),
    estimatedShippingDays: numberOrNull(formData.get("estimatedShippingDays")),
    merchant: String(formData.get("merchant") ?? "").trim(),
    productUrl: String(formData.get("productUrl") ?? "").trim(),
    imageUrl: String(formData.get("imageUrl") ?? "").trim() || null,
    description: String(formData.get("description") ?? "").trim() || null,
  });
}

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    errors[issue.path.join(".") || "_root"] ??= issue.message;
  }
  return errors;
}

async function syncAlternatives(productId: string, formData: FormData) {
  const wanted = new Set(
    formData.getAll("alternativeIds").map(String).filter(Boolean),
  );
  wanted.delete(productId); // never self-referential
  const existing = await prisma.product.findMany({
    where: { id: { in: [...wanted] } },
    select: { id: true },
  });
  const validIds = existing.map((p) => p.id);
  await prisma.$transaction([
    prisma.productAlternative.deleteMany({ where: { productId } }),
    prisma.productAlternative.createMany({
      data: validIds.map((alternativeId) => ({ productId, alternativeId })),
    }),
  ]);
}

export async function createProductAction(
  _prev: ProductFormState,
  formData: FormData,
): Promise<ProductFormState> {
  const admin = await requireAdmin();
  const parsed = parseProductForm(formData);
  if (!parsed.success) {
    return { error: null, fieldErrors: fieldErrors(parsed.error.issues) };
  }
  let productId: string;
  try {
    const product = await prisma.product.create({ data: parsed.data });
    productId = product.id;
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      return { error: "A product with this slug already exists." };
    }
    throw error;
  }
  await syncAlternatives(productId, formData);
  await prisma.auditLog.create({
    data: {
      actorId: admin.id,
      action: "product.created",
      detail: { productId, slug: parsed.data.slug },
    },
  });
  log.info("product.created", { productId });
  revalidatePath("/admin/products");
  redirect("/admin/products");
}

export async function updateProductAction(
  productId: string,
  _prev: ProductFormState,
  formData: FormData,
): Promise<ProductFormState> {
  const admin = await requireAdmin();
  const existing = await prisma.product.findUnique({
    where: { id: productId },
    select: { id: true },
  });
  if (!existing) return { error: "Product not found." };

  const parsed = parseProductForm(formData);
  if (!parsed.success) {
    return { error: null, fieldErrors: fieldErrors(parsed.error.issues) };
  }
  try {
    await prisma.product.update({
      where: { id: productId },
      data: parsed.data,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      return { error: "A product with this slug already exists." };
    }
    throw error;
  }
  await syncAlternatives(productId, formData);
  await prisma.auditLog.create({
    data: {
      actorId: admin.id,
      action: "product.updated",
      detail: { productId, slug: parsed.data.slug },
    },
  });
  revalidatePath("/admin/products");
  redirect("/admin/products");
}

export async function toggleProductActiveAction(
  productId: string,
): Promise<void> {
  const admin = await requireAdmin();
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { active: true },
  });
  if (!product) return;
  await prisma.product.update({
    where: { id: productId },
    data: { active: !product.active },
  });
  await prisma.auditLog.create({
    data: {
      actorId: admin.id,
      action: product.active ? "product.deactivated" : "product.activated",
      detail: { productId },
    },
  });
  revalidatePath("/admin/products");
}
