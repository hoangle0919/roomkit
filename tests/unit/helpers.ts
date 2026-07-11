import type {
  CatalogProduct,
  EligibilityContext,
  ScoringContext,
} from "@/lib/recommendation/types";

export function makeProduct(
  overrides: Partial<CatalogProduct> = {},
): CatalogProduct {
  return {
    id: overrides.id ?? "prod_test",
    slug: "test-product",
    name: "Test Product",
    active: true,
    category: "LIGHTING",
    installationType: "TABLETOP",
    priceCents: 3000,
    currency: "USD",
    widthCm: 20,
    depthCm: 20,
    heightCm: 40,
    styleTags: ["WARM_MINIMAL"],
    roomTags: [],
    functionTags: ["BETTER_LIGHTING"],
    colorTags: ["warm white"],
    requiresDrilling: false,
    requiresAdhesive: false,
    isWallMounted: false,
    isFloorLamp: false,
    outletsRequired: 0,
    furnitureSlot: null,
    stockStatus: "IN_STOCK",
    estimatedShippingDays: 4,
    merchant: "Test Merchant",
    productUrl: "https://www.merchant.example/test-product",
    imageUrl: null,
    description: null,
    ...overrides,
  };
}

export function makeEligibilityContext(
  overrides: Partial<EligibilityContext> = {},
): EligibilityContext {
  return {
    budgetCents: 30_000, // $300
    roomType: "DORM_ROOM",
    roomWidthCm: 300,
    roomLengthCm: 400,
    roomHeightCm: 250,
    restrictions: [],
    retainedFurniture: [],
    ...overrides,
  };
}

export function makeScoringContext(
  overrides: Partial<ScoringContext> = {},
): ScoringContext {
  return {
    ...makeEligibilityContext(),
    styles: ["WARM_MINIMAL"],
    colorPreferences: ["warm white"],
    priorities: ["BETTER_LIGHTING"],
    ...overrides,
  };
}
