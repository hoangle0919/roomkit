import { describe, expect, it } from "vitest";
import {
  allowedTransitions,
  assertTransition,
  canTransition,
  InvalidTransitionError,
} from "@/lib/projects/status";

describe("project status transitions", () => {
  it("lets a user submit a draft but not approve it", () => {
    expect(canTransition("DRAFT", "SUBMITTED", "USER")).toBe(true);
    expect(canTransition("DRAFT", "APPROVED", "USER")).toBe(false);
    expect(canTransition("NEEDS_REVIEW", "APPROVED", "USER")).toBe(false);
  });

  it("reserves approval and delivery for admin/system", () => {
    expect(canTransition("NEEDS_REVIEW", "APPROVED", "ADMIN")).toBe(true);
    expect(canTransition("APPROVED", "DELIVERED", "ADMIN")).toBe(true);
    expect(canTransition("APPROVED", "DELIVERED", "SYSTEM")).toBe(true);
    expect(canTransition("APPROVED", "DELIVERED", "USER")).toBe(false);
  });

  it("only the system can complete processing", () => {
    expect(canTransition("PROCESSING", "NEEDS_REVIEW", "SYSTEM")).toBe(true);
    expect(canTransition("PROCESSING", "NEEDS_REVIEW", "USER")).toBe(false);
    expect(canTransition("PROCESSING", "FAILED", "SYSTEM")).toBe(true);
  });

  it("supports the needs-info loop", () => {
    expect(canTransition("SUBMITTED", "NEEDS_INFO", "ADMIN")).toBe(true);
    expect(canTransition("NEEDS_INFO", "SUBMITTED", "USER")).toBe(true);
  });

  it("supports retry from FAILED", () => {
    expect(canTransition("FAILED", "PROCESSING", "ADMIN")).toBe(true);
    expect(canTransition("FAILED", "PROCESSING", "SYSTEM")).toBe(true);
  });

  it("treats ARCHIVED as terminal", () => {
    for (const actor of ["USER", "ADMIN", "SYSTEM"] as const) {
      expect(allowedTransitions("ARCHIVED", actor)).toEqual([]);
    }
  });

  it("never allows skipping straight from DRAFT to DELIVERED", () => {
    for (const actor of ["USER", "ADMIN", "SYSTEM"] as const) {
      expect(canTransition("DRAFT", "DELIVERED", actor)).toBe(false);
    }
  });

  it("assertTransition is a retry-safe no-op for same-status", () => {
    expect(assertTransition("PROCESSING", "PROCESSING", "SYSTEM")).toEqual({
      noop: true,
    });
  });

  it("assertTransition throws a typed error on illegal moves", () => {
    expect(() => assertTransition("DRAFT", "APPROVED", "USER")).toThrow(
      InvalidTransitionError,
    );
  });
});
