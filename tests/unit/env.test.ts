import { describe, expect, it } from "vitest";
import { parseServerEnv } from "@/lib/env";

const validBase = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://user@localhost:5432/roomkit_test",
  AUTH_PROVIDER: "local",
  AUTH_SECRET: "0123456789abcdef0123456789abcdef",
};

describe("parseServerEnv", () => {
  it("accepts a valid mock-mode environment", () => {
    const env = parseServerEnv(validBase);
    expect(env.AI_PROVIDER).toBe("mock");
    expect(env.STORAGE_PROVIDER).toBe("local");
    expect(env.JOB_RUNNER).toBe("inline");
  });

  it("rejects a missing or malformed DATABASE_URL", () => {
    expect(() =>
      parseServerEnv({ ...validBase, DATABASE_URL: undefined }),
    ).toThrow(/DATABASE_URL/);
    expect(() =>
      parseServerEnv({ ...validBase, DATABASE_URL: "mysql://nope" }),
    ).toThrow(/postgresql/);
  });

  it("requires AUTH_SECRET for the local auth provider", () => {
    expect(() =>
      parseServerEnv({ ...validBase, AUTH_SECRET: undefined }),
    ).toThrow(/AUTH_SECRET/);
    expect(() =>
      parseServerEnv({ ...validBase, AUTH_SECRET: "too-short" }),
    ).toThrow();
  });

  it("requires Supabase keys when AUTH_PROVIDER=supabase", () => {
    expect(() =>
      parseServerEnv({ ...validBase, AUTH_PROVIDER: "supabase" }),
    ).toThrow(/SUPABASE/);
    expect(() =>
      parseServerEnv({
        ...validBase,
        AUTH_PROVIDER: "supabase",
        NEXT_PUBLIC_SUPABASE_URL: "https://proj.supabase.co",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key-anon-key-anon-key",
      }),
    ).not.toThrow();
  });

  it("requires an API key when AI_PROVIDER=anthropic", () => {
    expect(() =>
      parseServerEnv({ ...validBase, AI_PROVIDER: "anthropic" }),
    ).toThrow(/ANTHROPIC_API_KEY/);
  });

  it("rejects unknown provider values", () => {
    expect(() =>
      parseServerEnv({ ...validBase, AI_PROVIDER: "chatgpt" }),
    ).toThrow();
  });
});
