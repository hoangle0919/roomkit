import { describe, expect, it } from "vitest";
import { redact } from "@/lib/log";

describe("log redaction", () => {
  it("masks sensitive keys regardless of value", () => {
    const out = redact({
      token: "abc",
      password: "hunter2",
      Authorization: "Bearer xyz",
      sessionCookie: "roomkit_session=...",
      safe: "visible",
    }) as Record<string, unknown>;
    expect(out.token).toBe("[redacted]");
    expect(out.password).toBe("[redacted]");
    expect(out.Authorization).toBe("[redacted]");
    expect(out.sessionCookie).toBe("[redacted]");
    expect(out.safe).toBe("visible");
  });

  it("masks recognizable secret values in plain strings", () => {
    expect(redact("sk-ant-api03-secret")).toBe("[redacted]");
    expect(redact("eyJhbGciOiJIUzI1NiJ9.payload.sig")).toBe("[redacted]");
    expect(redact("just text")).toBe("just text");
  });

  it("recurses into nested objects and arrays", () => {
    const out = redact({
      nested: { apiKey: "x", list: [{ secretValue: "y" }] },
    }) as { nested: { apiKey: string; list: { secretValue: string }[] } };
    expect(out.nested.apiKey).toBe("[redacted]");
    expect(out.nested.list[0].secretValue).toBe("[redacted]");
  });
});
