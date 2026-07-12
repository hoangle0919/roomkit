import { beforeAll, describe, expect, it } from "vitest";

let mintSignedImagePath: typeof import("@/lib/storage/signed-url").mintSignedImagePath;
let verifySignedImageRequest: typeof import("@/lib/storage/signed-url").verifySignedImageRequest;

beforeAll(async () => {
  process.env.DATABASE_URL = "postgresql://test@localhost:5432/roomkit_test";
  process.env.AUTH_SECRET = "unit-test-secret-0123456789abcdef012345";
  const mod = await import("@/lib/storage/signed-url");
  mintSignedImagePath = mod.mintSignedImagePath;
  verifySignedImageRequest = mod.verifySignedImageRequest;
});

function parse(path: string) {
  const url = new URL(path, "http://localhost");
  const [, , imageId, variant] = url.pathname.split("/").slice(1);
  return {
    imageId,
    variant: variant as "original" | "thumbnail",
    exp: Number(url.searchParams.get("exp")),
    sig: url.searchParams.get("sig") ?? "",
  };
}

describe("signed image URLs", () => {
  it("round-trips a freshly minted URL", () => {
    const { imageId, variant, exp, sig } = parse(
      mintSignedImagePath("img_1", "thumbnail"),
    );
    expect(imageId).toBe("img_1");
    expect(verifySignedImageRequest(imageId, variant, exp, sig)).toBe(true);
  });

  it("rejects expired URLs", () => {
    const { imageId, variant, sig } = parse(
      mintSignedImagePath("img_2", "original", 60),
    );
    const past = Math.floor(Date.now() / 1000) - 10;
    expect(verifySignedImageRequest(imageId, variant, past, sig)).toBe(false);
  });

  it("rejects tampered signatures, ids, variants, and expiries", () => {
    const minted = parse(mintSignedImagePath("img_3", "thumbnail"));
    expect(
      verifySignedImageRequest(
        minted.imageId,
        minted.variant,
        minted.exp,
        minted.sig.slice(0, -2) + "xx",
      ),
    ).toBe(false);
    expect(
      verifySignedImageRequest(
        "other_image",
        minted.variant,
        minted.exp,
        minted.sig,
      ),
    ).toBe(false);
    expect(
      verifySignedImageRequest(minted.imageId, "original", minted.exp, minted.sig),
    ).toBe(false);
    expect(
      verifySignedImageRequest(
        minted.imageId,
        minted.variant,
        minted.exp + 3600,
        minted.sig,
      ),
    ).toBe(false);
  });
});
