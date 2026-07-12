import { rm } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertValidKey } from "@/lib/storage/types";

const TEST_ROOT = "./storage/.vitest-storage";

let provider: typeof import("@/lib/storage/local").localStorageProvider;

beforeAll(async () => {
  process.env.DATABASE_URL = "postgresql://test@localhost:5432/roomkit_test";
  process.env.AUTH_SECRET = "unit-test-secret-0123456789abcdef012345";
  process.env.STORAGE_LOCAL_ROOT = TEST_ROOT;
  provider = (await import("@/lib/storage/local")).localStorageProvider;
});

afterAll(async () => {
  await rm(path.resolve(process.cwd(), TEST_ROOT), {
    recursive: true,
    force: true,
  });
});

describe("key validation", () => {
  it("accepts well-formed keys", () => {
    expect(() =>
      assertValidKey("projects/p1/images/i1/original.jpg"),
    ).not.toThrow();
  });

  it("rejects traversal and malformed keys", () => {
    for (const bad of [
      "../etc/passwd",
      "projects/../../secret",
      "/absolute/path",
      "projects//double",
      "projects/UPPER/case",
      "projects/space in key",
      "trailing/",
      "",
    ]) {
      expect(() => assertValidKey(bad), bad).toThrow();
    }
  });
});

describe("local storage provider", () => {
  it("round-trips put → get with content type", async () => {
    const key = "projects/test/images/a/original.jpg";
    await provider.put(key, Buffer.from("fake-bytes"), "image/jpeg");
    const fetched = await provider.get(key);
    expect(fetched?.data.toString()).toBe("fake-bytes");
    expect(fetched?.contentType).toBe("image/jpeg");
  });

  it("returns null for missing keys", async () => {
    expect(await provider.get("projects/test/images/missing.jpg")).toBeNull();
  });

  it("delete removes the object", async () => {
    const key = "projects/test/images/b/original.png";
    await provider.put(key, Buffer.from("x"), "image/png");
    await provider.delete(key);
    expect(await provider.get(key)).toBeNull();
  });
});
