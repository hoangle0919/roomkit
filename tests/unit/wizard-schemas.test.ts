import { describe, expect, it } from "vitest";
import {
  basicsStepSchema,
  budgetStepSchema,
  detailsStepSchema,
  dimensionsStepSchema,
  dollarsToCents,
  isWizardStep,
  nextStep,
  previousStep,
  styleStepSchema,
} from "@/lib/schemas/wizard";

describe("wizard schemas", () => {
  it("basics requires a name and a known room type", () => {
    expect(
      basicsStepSchema.safeParse({ name: "Dorm refresh", roomType: "DORM_ROOM" })
        .success,
    ).toBe(true);
    expect(
      basicsStepSchema.safeParse({ name: " ", roomType: "DORM_ROOM" }).success,
    ).toBe(false);
    expect(
      basicsStepSchema.safeParse({ name: "x", roomType: "GARAGE" }).success,
    ).toBe(false);
  });

  it("budget coerces dollars and enforces the band", () => {
    const parsed = budgetStepSchema.safeParse({ budgetDollars: "250" });
    expect(parsed.success).toBe(true);
    expect(budgetStepSchema.safeParse({ budgetDollars: "5" }).success).toBe(
      false,
    );
    expect(
      budgetStepSchema.safeParse({ budgetDollars: "10000000" }).success,
    ).toBe(false);
    expect(budgetStepSchema.safeParse({ budgetDollars: "abc" }).success).toBe(
      false,
    );
  });

  it("money conversion is exact integer cents", () => {
    expect(dollarsToCents(249.99)).toBe(24999);
    expect(dollarsToCents(75)).toBe(7500);
    expect(dollarsToCents(0.1 + 0.2)).toBe(30); // float noise rounded away
  });

  it("dimensions demand whole centimeters in range", () => {
    expect(
      dimensionsStepSchema.safeParse({
        roomWidthCm: "300",
        roomLengthCm: "400",
        roomHeightCm: "250",
      }).success,
    ).toBe(true);
    expect(
      dimensionsStepSchema.safeParse({
        roomWidthCm: "300.5",
        roomLengthCm: "400",
        roomHeightCm: "250",
      }).success,
    ).toBe(false);
    expect(
      dimensionsStepSchema.safeParse({
        roomWidthCm: "10",
        roomLengthCm: "400",
        roomHeightCm: "250",
      }).success,
    ).toBe(false);
  });

  it("style enforces 1–3 styles and at most 6 colors", () => {
    expect(
      styleStepSchema.safeParse({ styles: [], colorPreferences: [] }).success,
    ).toBe(false);
    expect(
      styleStepSchema.safeParse({
        styles: ["JAPANDI", "WARM_MINIMAL", "SOFT_MODERN", "DARK_AMBIENT"],
        colorPreferences: [],
      }).success,
    ).toBe(false);
    expect(
      styleStepSchema.safeParse({
        styles: ["JAPANDI"],
        colorPreferences: ["sage", "warm white"],
      }).success,
    ).toBe(true);
  });

  it("details enforces priorities and retained-furniture shape", () => {
    expect(
      detailsStepSchema.safeParse({
        restrictions: ["NO_DRILLING"],
        priorities: [],
        retainedFurniture: [],
        notes: "",
      }).success,
    ).toBe(false);
    const good = detailsStepSchema.safeParse({
      restrictions: [],
      priorities: ["BETTER_LIGHTING"],
      retainedFurniture: [{ label: "my desk", slot: "desk" }],
      notes: "radiator under window",
    });
    expect(good.success).toBe(true);
    expect(
      detailsStepSchema.safeParse({
        restrictions: [],
        priorities: ["BETTER_LIGHTING"],
        retainedFurniture: [{ nope: true }],
        notes: "",
      }).success,
    ).toBe(false);
  });

  it("step navigation is total and ordered", () => {
    expect(isWizardStep("budget")).toBe(true);
    expect(isWizardStep("nope")).toBe(false);
    expect(nextStep("basics")).toBe("budget");
    expect(nextStep("details")).toBe("photos");
    expect(nextStep("review")).toBeNull();
    expect(previousStep("basics")).toBeNull();
    expect(previousStep("review")).toBe("photos");
  });
});
