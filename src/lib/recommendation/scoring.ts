// Configurable 100-point product scoring. This is an internal ranking
// heuristic used to order *already eligible* products — it must never be
// shown to users as a scientific "compatibility percentage" and it can never
// resurrect a product that failed an eligibility gate.

import type {
  CatalogProduct,
  ScoreBreakdown,
  ScoringContext,
  ScoringWeights,
} from "./types";
import { DEFAULT_SCORING_WEIGHTS } from "./types";

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function overlapFraction<T>(productTags: T[], wanted: T[]): number {
  if (wanted.length === 0) return 0.7; // no preference — neutral, not zero
  if (productTags.length === 0) return 0.3; // untagged — weakly penalized
  const wantedSet = new Set(wanted);
  const hits = productTags.filter((tag) => wantedSet.has(tag)).length;
  return clamp01(hits / Math.min(wantedSet.size, productTags.length || 1));
}

function styleMatch(product: CatalogProduct, ctx: ScoringContext): number {
  return overlapFraction(product.styleTags, ctx.styles);
}

function functionalRelevance(
  product: CatalogProduct,
  ctx: ScoringContext,
): number {
  return overlapFraction(product.functionTags, ctx.priorities);
}

// Cheaper products leave more budget for the rest of the bundle. An item
// consuming half the total budget or more scores zero here.
function budgetEfficiency(product: CatalogProduct, ctx: ScoringContext): number {
  if (ctx.budgetCents <= 0) return 0;
  const share = product.priceCents / (ctx.budgetCents * 0.5);
  return clamp01(1 - share);
}

// Full marks when the product occupies at most 60% of the smaller room
// dimension; declining to zero at 100% (where eligibility would cut it off).
function sizeCompatibility(product: CatalogProduct, ctx: ScoringContext): number {
  const { roomWidthCm, roomLengthCm } = ctx;
  if (roomWidthCm === null || roomLengthCm === null) return 0.5;
  if (product.widthCm === null || product.depthCm === null) return 0.5;
  const longestProductSide = Math.max(product.widthCm, product.depthCm);
  const smallerRoomSide = Math.min(roomWidthCm, roomLengthCm);
  if (smallerRoomSide <= 0) return 0;
  const ratio = longestProductSide / smallerRoomSide;
  if (ratio <= 0.6) return 1;
  if (ratio >= 1) return 0;
  return clamp01((1 - ratio) / 0.4);
}

function colorCompatibility(
  product: CatalogProduct,
  ctx: ScoringContext,
): number {
  const wanted = ctx.colorPreferences.map((c) => c.toLowerCase().trim());
  const tags = product.colorTags.map((c) => c.toLowerCase().trim());
  return overlapFraction(tags, wanted);
}

function shippingAvailability(product: CatalogProduct): number {
  let stock: number;
  switch (product.stockStatus) {
    case "IN_STOCK":
      stock = 1;
      break;
    case "LOW_STOCK":
      stock = 0.5;
      break;
    default:
      // OUT_OF_STOCK / DISCONTINUED never reach scoring (eligibility gate),
      // but score them zero defensively.
      stock = 0;
  }
  const days = product.estimatedShippingDays;
  const shipping =
    days === null ? 0.5 : days <= 5 ? 1 : days >= 21 ? 0 : (21 - days) / 16;
  return clamp01(0.6 * stock + 0.4 * shipping);
}

export function validateWeights(weights: ScoringWeights): void {
  const values = Object.values(weights);
  if (values.some((w) => w < 0)) {
    throw new Error("Scoring weights must be non-negative");
  }
  const sum = values.reduce((acc, w) => acc + w, 0);
  if (Math.round(sum) !== 100) {
    throw new Error(`Scoring weights must sum to 100, got ${sum}`);
  }
}

export function scoreProduct(
  product: CatalogProduct,
  ctx: ScoringContext,
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS,
): ScoreBreakdown {
  validateWeights(weights);
  const components = {
    styleMatch: weights.styleMatch * styleMatch(product, ctx),
    functionalRelevance:
      weights.functionalRelevance * functionalRelevance(product, ctx),
    budgetEfficiency: weights.budgetEfficiency * budgetEfficiency(product, ctx),
    sizeCompatibility:
      weights.sizeCompatibility * sizeCompatibility(product, ctx),
    colorCompatibility:
      weights.colorCompatibility * colorCompatibility(product, ctx),
    shippingAvailability:
      weights.shippingAvailability * shippingAvailability(product),
  };
  const total = Object.values(components).reduce((acc, v) => acc + v, 0);
  return { total: Math.round(total * 100) / 100, components };
}

export function rankProducts(
  products: CatalogProduct[],
  ctx: ScoringContext,
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS,
): { product: CatalogProduct; score: ScoreBreakdown }[] {
  return products
    .map((product) => ({ product, score: scoreProduct(product, ctx, weights) }))
    .sort(
      (a, b) =>
        b.score.total - a.score.total ||
        a.product.priceCents - b.product.priceCents ||
        a.product.slug.localeCompare(b.product.slug),
    );
}
