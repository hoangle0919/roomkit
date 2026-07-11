import { describe, expect, it } from "vitest";
import {
  evaluateProductEligibility,
  filterEligibleProducts,
} from "@/lib/recommendation/eligibility";
import type { RejectionCode } from "@/lib/recommendation/types";
import { makeEligibilityContext, makeProduct } from "./helpers";

function rejectionCodes(
  product: Parameters<typeof evaluateProductEligibility>[0],
  ctx: Parameters<typeof evaluateProductEligibility>[1],
): RejectionCode[] {
  const result = evaluateProductEligibility(product, ctx);
  return result.eligible ? [] : result.reasons.map((r) => r.code);
}

describe("evaluateProductEligibility", () => {
  it("accepts a compatible in-stock product within budget", () => {
    const result = evaluateProductEligibility(
      makeProduct(),
      makeEligibilityContext(),
    );
    expect(result.eligible).toBe(true);
  });

  it("rejects a product over budget", () => {
    expect(
      rejectionCodes(
        makeProduct({ priceCents: 40_000 }),
        makeEligibilityContext({ budgetCents: 30_000 }),
      ),
    ).toContain("OVER_BUDGET");
  });

  it("respects remaining-budget override", () => {
    const product = makeProduct({ priceCents: 5_000 });
    const ctx = makeEligibilityContext({ budgetCents: 30_000 });
    expect(evaluateProductEligibility(product, ctx).eligible).toBe(true);
    const constrained = evaluateProductEligibility(product, ctx, {
      remainingBudgetCents: 4_999,
    });
    expect(constrained.eligible).toBe(false);
  });

  it("rejects drilling products when NO_DRILLING is set", () => {
    expect(
      rejectionCodes(
        makeProduct({ requiresDrilling: true }),
        makeEligibilityContext({ restrictions: ["NO_DRILLING"] }),
      ),
    ).toContain("REQUIRES_DRILLING");
  });

  it("allows drilling products when NO_DRILLING is not set", () => {
    expect(
      evaluateProductEligibility(
        makeProduct({ requiresDrilling: true }),
        makeEligibilityContext(),
      ).eligible,
    ).toBe(true);
  });

  it("rejects adhesive products under NO_ADHESIVE", () => {
    expect(
      rejectionCodes(
        makeProduct({ requiresAdhesive: true }),
        makeEligibilityContext({ restrictions: ["NO_ADHESIVE"] }),
      ),
    ).toContain("REQUIRES_ADHESIVE");
  });

  it("rejects floor lamps under NO_FLOOR_LAMPS", () => {
    expect(
      rejectionCodes(
        makeProduct({ isFloorLamp: true }),
        makeEligibilityContext({ restrictions: ["NO_FLOOR_LAMPS"] }),
      ),
    ).toContain("FLOOR_LAMP_FORBIDDEN");
  });

  it("rejects wall-mounted products under NO_WALL_MOUNTED", () => {
    expect(
      rejectionCodes(
        makeProduct({ isWallMounted: true }),
        makeEligibilityContext({ restrictions: ["NO_WALL_MOUNTED"] }),
      ),
    ).toContain("WALL_MOUNTED_FORBIDDEN");
  });

  it("rejects multi-outlet products under LIMITED_OUTLETS", () => {
    expect(
      rejectionCodes(
        makeProduct({ outletsRequired: 2 }),
        makeEligibilityContext({ restrictions: ["LIMITED_OUTLETS"] }),
      ),
    ).toContain("ELECTRICAL_LIMIT");
    expect(
      evaluateProductEligibility(
        makeProduct({ outletsRequired: 1 }),
        makeEligibilityContext({ restrictions: ["LIMITED_OUTLETS"] }),
      ).eligible,
    ).toBe(true);
  });

  it("rejects out-of-stock, discontinued, and inactive products", () => {
    const ctx = makeEligibilityContext();
    expect(
      rejectionCodes(makeProduct({ stockStatus: "OUT_OF_STOCK" }), ctx),
    ).toContain("OUT_OF_STOCK");
    expect(
      rejectionCodes(makeProduct({ stockStatus: "DISCONTINUED" }), ctx),
    ).toContain("OUT_OF_STOCK");
    expect(rejectionCodes(makeProduct({ active: false }), ctx)).toContain(
      "INACTIVE",
    );
  });

  it("rejects products missing required dimensions", () => {
    expect(
      rejectionCodes(
        makeProduct({ category: "RUG", widthCm: null, depthCm: null }),
        makeEligibilityContext(),
      ),
    ).toContain("MISSING_DIMENSIONS");
  });

  it("does not require dimensions for non-footprint categories", () => {
    expect(
      evaluateProductEligibility(
        makeProduct({
          category: "BEDDING",
          installationType: "LAY_FLAT",
          widthCm: null,
          depthCm: null,
          heightCm: null,
        }),
        makeEligibilityContext(),
      ).eligible,
    ).toBe(true);
  });

  it("rejects products that do not fit the room footprint (with rotation)", () => {
    const ctx = makeEligibilityContext({
      roomWidthCm: 200,
      roomLengthCm: 300,
    });
    // 250x250 fits neither orientation of a 200x300 room.
    expect(
      rejectionCodes(
        makeProduct({ category: "RUG", widthCm: 250, depthCm: 250 }),
        ctx,
      ),
    ).toContain("OVERSIZED");
    // 250x180 fits rotated.
    expect(
      evaluateProductEligibility(
        makeProduct({ category: "RUG", widthCm: 250, depthCm: 180 }),
        ctx,
      ).eligible,
    ).toBe(true);
  });

  it("rejects floor-standing items taller than the ceiling", () => {
    expect(
      rejectionCodes(
        makeProduct({ installationType: "FREESTANDING", heightCm: 260 }),
        makeEligibilityContext({ roomHeightCm: 250 }),
      ),
    ).toContain("OVERSIZED");
  });

  it("rejects room-incompatible products", () => {
    expect(
      rejectionCodes(
        makeProduct({ roomTags: ["LIVING_ROOM"] }),
        makeEligibilityContext({ roomType: "DORM_ROOM" }),
      ),
    ).toContain("ROOM_INCOMPATIBLE");
  });

  it("rejects furniture conflicting with retained furniture", () => {
    const ctx = makeEligibilityContext({
      retainedFurniture: [{ label: "my standing desk" }],
    });
    expect(
      rejectionCodes(
        makeProduct({ category: "FURNITURE", furnitureSlot: "desk" }),
        ctx,
      ),
    ).toContain("RETAINED_FURNITURE_CONFLICT");
    expect(
      evaluateProductEligibility(
        makeProduct({ category: "FURNITURE", furnitureSlot: "chair" }),
        ctx,
      ).eligible,
    ).toBe(true);
  });

  it("collects multiple rejection reasons", () => {
    const codes = rejectionCodes(
      makeProduct({
        requiresDrilling: true,
        isWallMounted: true,
        priceCents: 99_999,
      }),
      makeEligibilityContext({
        budgetCents: 10_000,
        restrictions: ["NO_DRILLING", "NO_WALL_MOUNTED"],
      }),
    );
    expect(codes).toEqual(
      expect.arrayContaining([
        "OVER_BUDGET",
        "REQUIRES_DRILLING",
        "WALL_MOUNTED_FORBIDDEN",
      ]),
    );
  });

  it("filterEligibleProducts partitions and reports reasons", () => {
    const good = makeProduct({ id: "good" });
    const bad = makeProduct({ id: "bad", stockStatus: "OUT_OF_STOCK" });
    const { eligible, rejected } = filterEligibleProducts(
      [good, bad],
      makeEligibilityContext(),
    );
    expect(eligible.map((p) => p.id)).toEqual(["good"]);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reasons[0].code).toBe("OUT_OF_STOCK");
  });
});
