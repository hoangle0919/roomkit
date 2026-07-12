// Bridge between the persistence layer and the pure recommendation engine:
// a Prisma Product row becomes the engine's CatalogProduct. Field names are
// deliberately identical; this mapper keeps the engine free of generated
// client types and is the single place a schema drift would surface.

import type { Product } from "@/generated/prisma/client";
import type { CatalogProduct } from "@/lib/recommendation/types";

export function toCatalogProduct(product: Product): CatalogProduct {
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    active: product.active,
    category: product.category,
    installationType: product.installationType,
    priceCents: product.priceCents,
    currency: product.currency,
    widthCm: product.widthCm,
    depthCm: product.depthCm,
    heightCm: product.heightCm,
    styleTags: product.styleTags,
    roomTags: product.roomTags,
    functionTags: product.functionTags,
    colorTags: product.colorTags,
    requiresDrilling: product.requiresDrilling,
    requiresAdhesive: product.requiresAdhesive,
    isWallMounted: product.isWallMounted,
    isFloorLamp: product.isFloorLamp,
    outletsRequired: product.outletsRequired,
    furnitureSlot: product.furnitureSlot,
    stockStatus: product.stockStatus,
    estimatedShippingDays: product.estimatedShippingDays,
    merchant: product.merchant,
    productUrl: product.productUrl,
    imageUrl: product.imageUrl,
    description: product.description,
  };
}
