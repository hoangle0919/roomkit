// Short-lived signed URLs for plan concept visualizations — same HMAC
// scheme as room images (see signed-url.ts) with a distinct subject prefix
// so the two token spaces can never be confused.

import { createHmac, timingSafeEqual } from "node:crypto";
import { serverEnv } from "@/lib/env";

function secret(): string {
  const env = serverEnv();
  if (!env.AUTH_SECRET) {
    throw new Error("AUTH_SECRET is required for signed URLs");
  }
  return env.AUTH_SECRET;
}

function signature(planId: string, exp: number): string {
  return createHmac("sha256", secret())
    .update(`plan-viz|${planId}|${exp}`)
    .digest("base64url");
}

export function mintSignedVisualizationPath(
  planId: string,
  ttlSeconds?: number,
): string {
  const ttl = ttlSeconds ?? serverEnv().SIGNED_URL_TTL_SECONDS;
  const exp = Math.floor(Date.now() / 1000) + ttl;
  return `/api/plans/${planId}/visualization?exp=${exp}&sig=${signature(planId, exp)}`;
}

export function verifySignedVisualizationRequest(
  planId: string,
  exp: number,
  sig: string,
): boolean {
  if (!Number.isInteger(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const expected = Buffer.from(signature(planId, exp));
  const provided = Buffer.from(sig);
  return (
    expected.length === provided.length && timingSafeEqual(expected, provided)
  );
}
