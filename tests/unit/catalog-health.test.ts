import { describe, expect, it } from "vitest";
import { catalogIssues } from "@/lib/catalog/health";
import { productInputSchema } from "@/lib/schemas/product";
import { SEED_PRODUCTS } from "@/lib/catalog/seed-products";
import { makeProduct } from "./helpers";

describe("catalogIssues", () => {
  it("flags missing dimensions on dimension-required categories", () => {
    const issues = catalogIssues(
      makeProduct({ category: "RUG", widthCm: null, depthCm: null }),
    );
    expect(issues.map((i) => i.code)).toContain("MISSING_DIMENSIONS");
  });

  it("flags invalid and placeholder URLs (adversarial test 16)", () => {
    expect(
      catalogIssues(makeProduct({ productUrl: "http://insecure.example" })).map(
        (i) => i.code,
      ),
    ).toContain("INVALID_URL");
    expect(
      catalogIssues(makeProduct({ productUrl: "not-a-url" })).map(
        (i) => i.code,
      ),
    ).toContain("INVALID_URL");
    expect(
      catalogIssues(
        makeProduct({ productUrl: "https://www.merchant.example/thing" }),
      ).map((i) => i.code),
    ).toContain("PLACEHOLDER_URL");
  });

  it("flags missing tags, shipping estimates, and unavailability", () => {
    const codes = catalogIssues(
      makeProduct({
        styleTags: [],
        functionTags: [],
        estimatedShippingDays: null,
        stockStatus: "OUT_OF_STOCK",
      }),
    ).map((i) => i.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        "NO_STYLE_TAGS",
        "NO_FUNCTION_TAGS",
        "NO_SHIPPING_ESTIMATE",
        "UNAVAILABLE",
      ]),
    );
  });

  it("repaired seed catalog has no data-repair issues beyond placeholders and fixtures", () => {
    for (const raw of SEED_PRODUCTS) {
      const product = productInputSchema.parse(raw);
      const issues = catalogIssues({ ...product, id: product.slug }).filter(
        (i) => i.code !== "PLACEHOLDER_URL" && i.code !== "UNAVAILABLE",
      );
      expect(issues, `${product.slug}: ${issues.map((i) => i.code)}`).toEqual(
        [],
      );
    }
  });
});
