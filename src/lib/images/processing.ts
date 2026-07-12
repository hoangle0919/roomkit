// Upload validation and processing. Nothing is trusted about an uploaded
// file: extension and declared MIME are hints at best. Every file must
// (1) match a whitelisted magic-byte signature, (2) decode as a real image
// within pixel limits, and (3) be re-encoded — which strips EXIF/GPS
// metadata and neutralizes any non-image payload riding in the container.

import sharp, { type Metadata } from "sharp";

export const MAX_IMAGES_PER_PROJECT = 5;
export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MIN_PIXEL_DIM = 200;
export const MAX_PIXEL_DIM = 8000;
export const THUMBNAIL_WIDTH = 480;

export const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export type AllowedMime = (typeof ALLOWED_MIME_TYPES)[number];

export type ProcessingFailure =
  | "FILE_TOO_LARGE"
  | "UNSUPPORTED_TYPE"
  | "NOT_AN_IMAGE"
  | "DIMENSIONS_OUT_OF_RANGE";

export interface ProcessedImage {
  original: {
    data: Buffer;
    mime: AllowedMime;
    extension: string;
    width: number;
    height: number;
  };
  thumbnail: { data: Buffer; mime: "image/webp"; extension: "webp" };
}

export type ProcessingResult =
  | { ok: true; image: ProcessedImage }
  | { ok: false; reason: ProcessingFailure; message: string };

function sniffMime(buffer: Buffer): AllowedMime | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 8 &&
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return "image/png";
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export async function validateAndProcessImage(
  buffer: Buffer,
  declaredMime: string,
): Promise<ProcessingResult> {
  if (buffer.length > MAX_FILE_BYTES) {
    return {
      ok: false,
      reason: "FILE_TOO_LARGE",
      message: `Images must be under ${MAX_FILE_BYTES / (1024 * 1024)} MB.`,
    };
  }

  // Magic bytes are authoritative; the declared type must also be on the
  // whitelist so a renamed .exe fails even if its bytes happened to sniff.
  const sniffed = sniffMime(buffer);
  if (
    !sniffed ||
    !ALLOWED_MIME_TYPES.includes(declaredMime as AllowedMime)
  ) {
    return {
      ok: false,
      reason: "UNSUPPORTED_TYPE",
      message: "Only JPEG, PNG, and WebP photos are supported.",
    };
  }

  let metadata: Metadata;
  try {
    metadata = await sharp(buffer, { limitInputPixels: MAX_PIXEL_DIM ** 2 })
      .metadata();
  } catch {
    return {
      ok: false,
      reason: "NOT_AN_IMAGE",
      message: "The file could not be read as an image.",
    };
  }

  const { width, height } = metadata;
  if (
    !width ||
    !height ||
    width < MIN_PIXEL_DIM ||
    height < MIN_PIXEL_DIM ||
    width > MAX_PIXEL_DIM ||
    height > MAX_PIXEL_DIM
  ) {
    return {
      ok: false,
      reason: "DIMENSIONS_OUT_OF_RANGE",
      message: `Photos must be between ${MIN_PIXEL_DIM}×${MIN_PIXEL_DIM} and ${MAX_PIXEL_DIM}×${MAX_PIXEL_DIM} pixels.`,
    };
  }

  try {
    // .rotate() applies EXIF orientation before the metadata (including
    // GPS) is dropped by re-encoding without .withMetadata().
    const base = sharp(buffer, { limitInputPixels: MAX_PIXEL_DIM ** 2 }).rotate();

    let original: Buffer;
    let mime: AllowedMime;
    let extension: string;
    if (sniffed === "image/png") {
      original = await base.clone().png().toBuffer();
      mime = "image/png";
      extension = "png";
    } else if (sniffed === "image/webp") {
      original = await base.clone().webp({ quality: 92 }).toBuffer();
      mime = "image/webp";
      extension = "webp";
    } else {
      original = await base.clone().jpeg({ quality: 92 }).toBuffer();
      mime = "image/jpeg";
      extension = "jpg";
    }

    const processedMeta = await sharp(original).metadata();
    const thumbnail = await base
      .clone()
      .resize({ width: THUMBNAIL_WIDTH, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();

    return {
      ok: true,
      image: {
        original: {
          data: original,
          mime,
          extension,
          width: processedMeta.width ?? width,
          height: processedMeta.height ?? height,
        },
        thumbnail: { data: thumbnail, mime: "image/webp", extension: "webp" },
      },
    };
  } catch {
    return {
      ok: false,
      reason: "NOT_AN_IMAGE",
      message: "The image could not be processed.",
    };
  }
}
