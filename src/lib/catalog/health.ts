// Catalog data-quality checks. A product with issues still exists (and the
// eligibility engine independently rejects it where the issue is critical),
// but the admin catalog surfaces these so incomplete records get repaired
// instead of silently starving recommendations.

import { z } from "zod";
import { DIMENSION_REQUIRED_CATEGORIES } from "@/lib/recommendation/eligibility";
import type { CatalogProduct } from "@/lib/recommendation/types";

export interface CatalogIssue {
  code:
    | "MISSING_DIMENSIONS"
    | "INVALID_URL"
    | "PLACEHOLDER_URL"
    | "NO_STYLE_TAGS"
    | "NO_FUNCTION_TAGS"
    | "NO_SHIPPING_ESTIMATE"
    | "UNAVAILABLE";
  message: string;
}

const httpsUrl = z.url({ protocol: /^https$/ });

export function catalogIssues(product: CatalogProduct): CatalogIssue[] {
  const issues: CatalogIssue[] = [];

  if (
    DIMENSION_REQUIRED_CATEGORIES.has(product.category) &&
    (product.widthCm === null || product.depthCm === null)
  ) {
    issues.push({
      code: "MISSING_DIMENSIONS",
      message: `${product.category} products need width and depth — eligibility rejects this record until repaired.`,
    });
  }

  if (!httpsUrl.safeParse(product.productUrl).success) {
    issues.push({
      code: "INVALID_URL",
      message: "External product URL is not a valid https URL.",
    });
  } else if (/\.example(\/|$)/.test(product.productUrl)) {
    issues.push({
      code: "PLACEHOLDER_URL",
      message:
        "Product URL is a documented placeholder — replace with the real merchant link before beta launch.",
    });
  }

  if (product.styleTags.length === 0) {
    issues.push({
      code: "NO_STYLE_TAGS",
      message: "No style tags — style scoring treats this product as weak everywhere.",
    });
  }
  if (product.functionTags.length === 0) {
    issues.push({
      code: "NO_FUNCTION_TAGS",
      message:
        "No function tags — the product can never fill a priority slot in bundles.",
    });
  }
  if (product.estimatedShippingDays === null) {
    issues.push({
      code: "NO_SHIPPING_ESTIMATE",
      message: "No shipping estimate — availability scoring defaults to neutral.",
    });
  }
  if (
    product.stockStatus === "OUT_OF_STOCK" ||
    product.stockStatus === "DISCONTINUED" ||
    !product.active
  ) {
    issues.push({
      code: "UNAVAILABLE",
      message: "Currently unavailable — excluded from all recommendations.",
    });
  }

  return issues;
}
