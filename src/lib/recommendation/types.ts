import type {
  BundleItemRole,
  InstallationType,
  Priority,
  ProductCategory,
  Restriction,
  RoomType,
  StockStatus,
  Style,
} from "@/lib/domain/enums";

// Furniture the user keeps. `slot` is optional structured data; free-text
// labels are matched against known slot keywords as a fallback.
export interface RetainedFurnitureItem {
  label: string;
  slot?: string;
}

// The deterministic engine's view of a project. Constructed from the
// immutable submitted snapshot, never from mutable draft state.
export interface EligibilityContext {
  budgetCents: number;
  roomType: RoomType;
  roomWidthCm: number | null;
  roomLengthCm: number | null;
  roomHeightCm: number | null;
  restrictions: Restriction[];
  retainedFurniture: RetainedFurnitureItem[];
}

// The deterministic engine's view of a product. Mirrors the Prisma Product
// model but stays decoupled from the generated client so the engine is a
// pure, dependency-free module.
export interface CatalogProduct {
  id: string;
  slug: string;
  name: string;
  active: boolean;
  category: ProductCategory;
  installationType: InstallationType;
  priceCents: number;
  currency: string;
  widthCm: number | null;
  depthCm: number | null;
  heightCm: number | null;
  styleTags: Style[];
  roomTags: RoomType[];
  functionTags: Priority[];
  colorTags: string[];
  requiresDrilling: boolean;
  requiresAdhesive: boolean;
  isWallMounted: boolean;
  isFloorLamp: boolean;
  outletsRequired: number;
  furnitureSlot: string | null;
  stockStatus: StockStatus;
  estimatedShippingDays: number | null;
  merchant: string;
  productUrl: string;
  imageUrl: string | null;
  description: string | null;
}

export const REJECTION_CODES = [
  "MISSING_PRICE",
  "MISSING_DIMENSIONS",
  "INVALID_CURRENCY",
  "INACTIVE",
  "OUT_OF_STOCK",
  "OVER_BUDGET",
  "ROOM_INCOMPATIBLE",
  "REQUIRES_DRILLING",
  "REQUIRES_ADHESIVE",
  "FLOOR_LAMP_FORBIDDEN",
  "WALL_MOUNTED_FORBIDDEN",
  "ELECTRICAL_LIMIT",
  "OVERSIZED",
  "RETAINED_FURNITURE_CONFLICT",
] as const;
export type RejectionCode = (typeof REJECTION_CODES)[number];

export interface RejectionReason {
  code: RejectionCode;
  message: string;
}

export type EligibilityResult =
  | { eligible: true }
  | { eligible: false; reasons: RejectionReason[] };

// Scoring ---------------------------------------------------------------

// Weights must sum to 100. Scoring is an internal ranking heuristic and is
// never surfaced to users as a "compatibility percentage".
export interface ScoringWeights {
  styleMatch: number;
  functionalRelevance: number;
  budgetEfficiency: number;
  sizeCompatibility: number;
  colorCompatibility: number;
  shippingAvailability: number;
}

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  styleMatch: 25,
  functionalRelevance: 25,
  budgetEfficiency: 15,
  sizeCompatibility: 15,
  colorCompatibility: 10,
  shippingAvailability: 10,
};

export interface ScoringContext extends EligibilityContext {
  styles: Style[];
  colorPreferences: string[];
  priorities: Priority[];
}

export interface ScoreBreakdown {
  total: number;
  components: Record<keyof ScoringWeights, number>;
}

// Bundles ---------------------------------------------------------------

export interface BundleCandidate {
  product: CatalogProduct;
  score: ScoreBreakdown;
}

export interface ProposedBundleItem {
  product: CatalogProduct;
  role: BundleItemRole;
  quantity: number;
  priceSnapshotCents: number;
  // Products that could fill the same slot; already eligibility-checked.
  alternatives: CatalogProduct[];
  // The priority (if any) whose slot this item fills.
  servesPriority: Priority | null;
}

export interface ProposedBundle {
  items: ProposedBundleItem[];
  totalCents: number;
  remainingBudgetCents: number;
}

export const BUNDLE_VIOLATION_CODES = [
  "OVER_BUDGET_TOTAL",
  "INELIGIBLE_ITEM",
  "BAD_QUANTITY",
  "OUTLET_BUDGET_EXCEEDED",
  "TOTAL_MISMATCH",
] as const;
export type BundleViolationCode = (typeof BUNDLE_VIOLATION_CODES)[number];

export interface BundleViolation {
  code: BundleViolationCode;
  message: string;
  productId?: string;
}

export interface BundleValidationResult {
  valid: boolean;
  violations: BundleViolation[];
}

// When LIMITED_OUTLETS is set, the whole bundle may consume at most this
// many outlets (hard constraint, enforced at bundle level).
export const LIMITED_OUTLETS_BUNDLE_MAX = 2;
// A single product needing more than this many outlets is rejected outright
// under LIMITED_OUTLETS.
export const LIMITED_OUTLETS_PRODUCT_MAX = 1;
