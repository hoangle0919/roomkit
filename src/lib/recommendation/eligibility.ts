// Deterministic product eligibility. AI never decides eligibility: every
// product passes through these gates before it can be scored, selected, or
// swapped in, and again whenever a bundle is revalidated.

import { FURNITURE_SLOTS } from "@/lib/domain/enums";
import type {
  CatalogProduct,
  EligibilityContext,
  EligibilityResult,
  RejectionReason,
} from "./types";
import { LIMITED_OUTLETS_PRODUCT_MAX } from "./types";

// Categories whose physical footprint makes dimensions mandatory. A product
// in one of these categories with no usable dimensions is rejected as
// missing critical data rather than waved through.
export const DIMENSION_REQUIRED_CATEGORIES = new Set([
  "RUG",
  "FURNITURE",
  "MIRROR",
  "STORAGE",
]);

// Floor-standing installation types whose height must clear the ceiling.
const FLOOR_STANDING = new Set(["FREESTANDING", "LEANING"]);

function normalizeSlot(text: string): string | null {
  const lower = text.toLowerCase();
  for (const slot of FURNITURE_SLOTS) {
    if (lower.includes(slot)) return slot;
  }
  return null;
}

export function evaluateProductEligibility(
  product: CatalogProduct,
  ctx: EligibilityContext,
  options: { remainingBudgetCents?: number } = {},
): EligibilityResult {
  const reasons: RejectionReason[] = [];
  const budget = options.remainingBudgetCents ?? ctx.budgetCents;

  // --- Missing critical data -------------------------------------------
  if (!Number.isInteger(product.priceCents) || product.priceCents <= 0) {
    reasons.push({
      code: "MISSING_PRICE",
      message: "Product has no valid price.",
    });
  }
  if (product.currency !== "USD") {
    reasons.push({
      code: "INVALID_CURRENCY",
      message: `Unsupported currency ${product.currency}.`,
    });
  }
  const hasFootprint = product.widthCm !== null && product.depthCm !== null;
  if (DIMENSION_REQUIRED_CATEGORIES.has(product.category) && !hasFootprint) {
    reasons.push({
      code: "MISSING_DIMENSIONS",
      message: `${product.category} products require width and depth dimensions.`,
    });
  }

  // --- Availability ------------------------------------------------------
  if (!product.active) {
    reasons.push({ code: "INACTIVE", message: "Product is deactivated." });
  }
  if (
    product.stockStatus === "OUT_OF_STOCK" ||
    product.stockStatus === "DISCONTINUED"
  ) {
    reasons.push({
      code: "OUT_OF_STOCK",
      message: `Product is ${product.stockStatus === "DISCONTINUED" ? "discontinued" : "out of stock"}.`,
    });
  }

  // --- Budget ------------------------------------------------------------
  if (product.priceCents > 0 && product.priceCents > budget) {
    reasons.push({
      code: "OVER_BUDGET",
      message: `Price ${product.priceCents} exceeds available budget ${budget}.`,
    });
  }

  // --- Room compatibility --------------------------------------------------
  if (product.roomTags.length > 0 && !product.roomTags.includes(ctx.roomType)) {
    reasons.push({
      code: "ROOM_INCOMPATIBLE",
      message: `Product is not intended for room type ${ctx.roomType}.`,
    });
  }

  // --- Rental restrictions -------------------------------------------------
  const restrictions = new Set(ctx.restrictions);
  if (restrictions.has("NO_DRILLING") && product.requiresDrilling) {
    reasons.push({
      code: "REQUIRES_DRILLING",
      message: "Product requires drilling and the room forbids it.",
    });
  }
  if (restrictions.has("NO_ADHESIVE") && product.requiresAdhesive) {
    reasons.push({
      code: "REQUIRES_ADHESIVE",
      message: "Product requires adhesive and the room forbids it.",
    });
  }
  if (restrictions.has("NO_FLOOR_LAMPS") && product.isFloorLamp) {
    reasons.push({
      code: "FLOOR_LAMP_FORBIDDEN",
      message: "Floor lamps are excluded for this room.",
    });
  }
  if (restrictions.has("NO_WALL_MOUNTED") && product.isWallMounted) {
    reasons.push({
      code: "WALL_MOUNTED_FORBIDDEN",
      message: "Wall-mounted products are excluded for this room.",
    });
  }
  if (
    restrictions.has("LIMITED_OUTLETS") &&
    product.outletsRequired > LIMITED_OUTLETS_PRODUCT_MAX
  ) {
    reasons.push({
      code: "ELECTRICAL_LIMIT",
      message: `Product needs ${product.outletsRequired} outlets but the room has limited outlets.`,
    });
  }

  // --- Physical fit ----------------------------------------------------------
  // A product must fit within the room footprint, and floor-standing items
  // must clear the ceiling. Unknown room dimensions skip the check (they are
  // validated as required intake data before submission); unknown product
  // dimensions were handled above for categories where they are critical.
  const { roomWidthCm, roomLengthCm, roomHeightCm } = ctx;
  if (roomWidthCm !== null && roomLengthCm !== null && hasFootprint) {
    const pw = product.widthCm as number;
    const pd = product.depthCm as number;
    const fitsStraight = pw <= roomWidthCm && pd <= roomLengthCm;
    const fitsRotated = pw <= roomLengthCm && pd <= roomWidthCm;
    if (!fitsStraight && !fitsRotated) {
      reasons.push({
        code: "OVERSIZED",
        message: `Footprint ${pw}x${pd}cm does not fit the ${roomWidthCm}x${roomLengthCm}cm room.`,
      });
    }
  }
  if (
    roomHeightCm !== null &&
    product.heightCm !== null &&
    FLOOR_STANDING.has(product.installationType) &&
    product.heightCm > roomHeightCm
  ) {
    reasons.push({
      code: "OVERSIZED",
      message: `Height ${product.heightCm}cm exceeds ceiling height ${roomHeightCm}cm.`,
    });
  }

  // --- Retained furniture conflicts -----------------------------------------
  if (product.furnitureSlot) {
    const retainedSlots = new Set(
      ctx.retainedFurniture
        .map((item) => item.slot ?? normalizeSlot(item.label))
        .filter((slot): slot is string => slot !== null),
    );
    if (retainedSlots.has(product.furnitureSlot)) {
      reasons.push({
        code: "RETAINED_FURNITURE_CONFLICT",
        message: `User is keeping their ${product.furnitureSlot}; a replacement ${product.furnitureSlot} is excluded.`,
      });
    }
  }

  return reasons.length === 0
    ? { eligible: true }
    : { eligible: false, reasons };
}

export function filterEligibleProducts(
  products: CatalogProduct[],
  ctx: EligibilityContext,
): {
  eligible: CatalogProduct[];
  rejected: { product: CatalogProduct; reasons: RejectionReason[] }[];
} {
  const eligible: CatalogProduct[] = [];
  const rejected: { product: CatalogProduct; reasons: RejectionReason[] }[] =
    [];
  for (const product of products) {
    const result = evaluateProductEligibility(product, ctx);
    if (result.eligible) {
      eligible.push(product);
    } else {
      rejected.push({ product, reasons: result.reasons });
    }
  }
  return { eligible, rejected };
}
