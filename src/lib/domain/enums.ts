// Canonical domain vocabularies. Values mirror the Prisma enums in
// prisma/schema.prisma; these const arrays exist so Zod schemas and UI code
// can enumerate them without importing the generated client.

export const ROOM_TYPES = [
  "BEDROOM",
  "DORM_ROOM",
  "STUDY_CORNER",
  "LIVING_ROOM",
  "SHARED_BEDROOM",
] as const;
export type RoomType = (typeof ROOM_TYPES)[number];

export const ROOM_TYPE_LABELS: Record<RoomType, string> = {
  BEDROOM: "Bedroom",
  DORM_ROOM: "Dorm room",
  STUDY_CORNER: "Study corner",
  LIVING_ROOM: "Living room",
  SHARED_BEDROOM: "Shared bedroom",
};

export const STYLES = [
  "WARM_MINIMAL",
  "DARK_AMBIENT",
  "JAPANDI",
  "SOFT_MODERN",
  "COZY_STUDENT",
  "CLEAN_NEUTRAL",
] as const;
export type Style = (typeof STYLES)[number];

export const STYLE_LABELS: Record<Style, string> = {
  WARM_MINIMAL: "Warm minimal",
  DARK_AMBIENT: "Dark ambient",
  JAPANDI: "Japandi",
  SOFT_MODERN: "Soft modern",
  COZY_STUDENT: "Cozy student",
  CLEAN_NEUTRAL: "Clean neutral",
};

export const RESTRICTIONS = [
  "NO_DRILLING",
  "NO_PAINTING",
  "NO_ADHESIVE",
  "LIMITED_OUTLETS",
  "PRESERVE_FURNITURE",
  "SHARED_ROOM",
  "TEMPORARY_LEASE",
  "NO_FLOOR_LAMPS",
  "NO_WALL_MOUNTED",
] as const;
export type Restriction = (typeof RESTRICTIONS)[number];

export const RESTRICTION_LABELS: Record<Restriction, string> = {
  NO_DRILLING: "No drilling",
  NO_PAINTING: "No painting",
  NO_ADHESIVE: "No adhesive",
  LIMITED_OUTLETS: "Limited outlets",
  PRESERVE_FURNITURE: "Keep my furniture",
  SHARED_ROOM: "Shared room",
  TEMPORARY_LEASE: "Temporary lease",
  NO_FLOOR_LAMPS: "No floor lamps",
  NO_WALL_MOUNTED: "No wall-mounted products",
};

export const PRIORITIES = [
  "BETTER_LIGHTING",
  "BETTER_STUDY_SETUP",
  "MORE_STORAGE",
  "VISUAL_WARMTH",
  "CABLE_MANAGEMENT",
  "BETTER_SLEEP",
  "BETTER_VIDEO_CALL_BACKGROUND",
] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PRIORITY_LABELS: Record<Priority, string> = {
  BETTER_LIGHTING: "Better lighting",
  BETTER_STUDY_SETUP: "Better study setup",
  MORE_STORAGE: "More storage",
  VISUAL_WARMTH: "Visual warmth",
  CABLE_MANAGEMENT: "Cable management",
  BETTER_SLEEP: "Better sleep environment",
  BETTER_VIDEO_CALL_BACKGROUND: "Better video-call background",
};

export const PRODUCT_CATEGORIES = [
  "LIGHTING",
  "RUG",
  "CURTAIN",
  "BEDDING",
  "TEXTILE",
  "STORAGE",
  "DESK_ACCESSORY",
  "CABLE_MANAGEMENT",
  "DECOR",
  "MIRROR",
  "PLANT",
  "FURNITURE",
  "POWER",
] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const INSTALLATION_TYPES = [
  "FREESTANDING",
  "TABLETOP",
  "PLUG_IN",
  "TENSION_MOUNTED",
  "ADHESIVE_MOUNTED",
  "CLAMP_MOUNTED",
  "WALL_MOUNTED",
  "LEANING",
  "LAY_FLAT",
] as const;
export type InstallationType = (typeof INSTALLATION_TYPES)[number];

export const STOCK_STATUSES = [
  "IN_STOCK",
  "LOW_STOCK",
  "OUT_OF_STOCK",
  "DISCONTINUED",
] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

export const PROJECT_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "PROCESSING",
  "NEEDS_INFO",
  "NEEDS_REVIEW",
  "APPROVED",
  "DELIVERED",
  "FAILED",
  "ARCHIVED",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PLAN_TIERS = ["STANDARD", "LOWER_BUDGET", "UPGRADED"] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];

export const BUNDLE_ITEM_ROLES = ["ESSENTIAL", "OPTIONAL"] as const;
export type BundleItemRole = (typeof BUNDLE_ITEM_ROLES)[number];

// Furniture slots used to detect conflicts between recommended furniture and
// furniture the user is keeping.
export const FURNITURE_SLOTS = [
  "bed",
  "desk",
  "chair",
  "shelf",
  "dresser",
  "nightstand",
  "sofa",
  "table",
  "wardrobe",
] as const;
export type FurnitureSlot = (typeof FURNITURE_SLOTS)[number];

// Which product categories serve each user priority, and how central they
// are to it. Used for bundle slot allocation and functional-relevance scoring.
export const PRIORITY_CATEGORY_MAP: Record<
  Priority,
  { essential: ProductCategory[]; optional: ProductCategory[] }
> = {
  BETTER_LIGHTING: {
    essential: ["LIGHTING"],
    optional: ["MIRROR", "CURTAIN"],
  },
  BETTER_STUDY_SETUP: {
    essential: ["DESK_ACCESSORY", "LIGHTING"],
    optional: ["CABLE_MANAGEMENT", "STORAGE", "FURNITURE"],
  },
  MORE_STORAGE: {
    essential: ["STORAGE"],
    optional: ["FURNITURE", "DESK_ACCESSORY"],
  },
  VISUAL_WARMTH: {
    essential: ["TEXTILE", "RUG"],
    optional: ["DECOR", "PLANT", "LIGHTING", "BEDDING"],
  },
  CABLE_MANAGEMENT: {
    essential: ["CABLE_MANAGEMENT"],
    optional: ["POWER", "DESK_ACCESSORY"],
  },
  BETTER_SLEEP: {
    essential: ["CURTAIN", "BEDDING"],
    optional: ["LIGHTING", "TEXTILE"],
  },
  BETTER_VIDEO_CALL_BACKGROUND: {
    essential: ["DECOR", "LIGHTING"],
    optional: ["PLANT", "STORAGE", "TEXTILE"],
  },
};
