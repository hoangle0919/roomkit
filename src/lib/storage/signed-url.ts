// Short-lived signed URLs for private images. The URL carries an HMAC over
// imageId | variant | expiry, keyed by AUTH_SECRET — possession of a URL
// grants access only to that one variant of that one image until expiry.
// URLs are minted exclusively after a server-side ownership (or admin)
// check, and are never persisted or logged.

import { createHmac, timingSafeEqual } from "node:crypto";
import { serverEnv } from "@/lib/env";

export type ImageVariant = "original" | "thumbnail";

function secret(): string {
  const env = serverEnv();
  if (!env.AUTH_SECRET) {
    // Supabase-auth deployments still need AUTH_SECRET for URL signing.
    throw new Error("AUTH_SECRET is required for signed image URLs");
  }
  return env.AUTH_SECRET;
}

function signature(imageId: string, variant: ImageVariant, exp: number): string {
  return createHmac("sha256", secret())
    .update(`${imageId}|${variant}|${exp}`)
    .digest("base64url");
}

export function mintSignedImagePath(
  imageId: string,
  variant: ImageVariant,
  ttlSeconds?: number,
): string {
  const ttl = ttlSeconds ?? serverEnv().SIGNED_URL_TTL_SECONDS;
  const exp = Math.floor(Date.now() / 1000) + ttl;
  const sig = signature(imageId, variant, exp);
  return `/api/images/${imageId}/${variant}?exp=${exp}&sig=${sig}`;
}

export function verifySignedImageRequest(
  imageId: string,
  variant: ImageVariant,
  exp: number,
  sig: string,
): boolean {
  if (!Number.isInteger(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const expected = signature(imageId, variant, exp);
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}
