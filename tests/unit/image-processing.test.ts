import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { validateAndProcessImage } from "@/lib/images/processing";

async function makeJpeg(width = 800, height = 600): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 200, g: 180, b: 160 } },
  })
    .jpeg()
    .toBuffer();
}

describe("validateAndProcessImage", () => {
  it("accepts a valid JPEG and produces original + thumbnail", async () => {
    const result = await validateAndProcessImage(await makeJpeg(), "image/jpeg");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.image.original.mime).toBe("image/jpeg");
      expect(result.image.original.width).toBe(800);
      expect(result.image.thumbnail.mime).toBe("image/webp");
      const thumbMeta = await sharp(result.image.thumbnail.data).metadata();
      expect(thumbMeta.width).toBeLessThanOrEqual(480);
    }
  });

  it("accepts PNG and WebP, keeping their formats", async () => {
    const png = await sharp({
      create: { width: 400, height: 400, channels: 3, background: "#fff" },
    })
      .png()
      .toBuffer();
    const webp = await sharp({
      create: { width: 400, height: 400, channels: 3, background: "#fff" },
    })
      .webp()
      .toBuffer();
    const pngResult = await validateAndProcessImage(png, "image/png");
    const webpResult = await validateAndProcessImage(webp, "image/webp");
    expect(pngResult.ok && pngResult.image.original.mime).toBe("image/png");
    expect(webpResult.ok && webpResult.image.original.mime).toBe("image/webp");
  });

  it("strips EXIF metadata on re-encode", async () => {
    const withExif = await sharp({
      create: { width: 600, height: 400, channels: 3, background: "#ccc" },
    })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Copyright: "secret location data" } } })
      .toBuffer();
    const sourceMeta = await sharp(withExif).metadata();
    expect(sourceMeta.exif).toBeDefined();

    const result = await validateAndProcessImage(withExif, "image/jpeg");
    expect(result.ok).toBe(true);
    if (result.ok) {
      const cleaned = await sharp(result.image.original.data).metadata();
      expect(cleaned.exif).toBeUndefined();
    }
  });

  it("rejects a renamed non-image file (adversarial test 3)", async () => {
    const fake = Buffer.from("#!/bin/sh\necho pwned\n".repeat(100));
    const result = await validateAndProcessImage(fake, "image/jpeg");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("UNSUPPORTED_TYPE");
  });

  it("rejects a real image with a non-whitelisted declared type", async () => {
    const result = await validateAndProcessImage(
      await makeJpeg(),
      "application/octet-stream",
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("UNSUPPORTED_TYPE");
  });

  it("rejects oversized files (adversarial test 4)", async () => {
    const jpegHeader = Buffer.from([0xff, 0xd8, 0xff]);
    const huge = Buffer.concat([jpegHeader, Buffer.alloc(11 * 1024 * 1024)]);
    const result = await validateAndProcessImage(huge, "image/jpeg");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("FILE_TOO_LARGE");
  });

  it("rejects images outside pixel limits", async () => {
    const tiny = await makeJpeg(100, 100);
    const tinyResult = await validateAndProcessImage(tiny, "image/jpeg");
    expect(tinyResult.ok).toBe(false);
    if (!tinyResult.ok) {
      expect(tinyResult.reason).toBe("DIMENSIONS_OUT_OF_RANGE");
    }

    const skinny = await makeJpeg(8500, 300);
    const skinnyResult = await validateAndProcessImage(skinny, "image/jpeg");
    expect(skinnyResult.ok).toBe(false);
    if (!skinnyResult.ok) {
      expect(skinnyResult.reason).toBe("DIMENSIONS_OUT_OF_RANGE");
    }
  });

  it("rejects truncated image data that fails decoding", async () => {
    const valid = await makeJpeg();
    const truncated = valid.subarray(0, 60); // keeps magic bytes, breaks decode
    const result = await validateAndProcessImage(
      Buffer.from(truncated),
      "image/jpeg",
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(["NOT_AN_IMAGE", "DIMENSIONS_OUT_OF_RANGE"]).toContain(
        result.reason,
      );
    }
  });
});
