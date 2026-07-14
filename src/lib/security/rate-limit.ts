// Fixed-window rate limiting. In-memory by design: a private-beta single
// Node process needs no external store, and the interface below is the
// only thing a Redis-backed implementation would need to replace for a
// multi-instance deployment (see docs/DEPLOYMENT.md "Scaling rate limits").

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

// Bound memory growth: sweep expired buckets periodically instead of on
// every call. unref() so this timer never keeps the process alive (tests).
const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}, 60_000);
sweeper.unref?.();

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
}

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
}

export function rateLimit(key: string, options: RateLimitOptions): RateLimitResult {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    const resetAt = now + options.windowMs;
    buckets.set(key, { count: 1, resetAt });
    return { allowed: true, limit: options.limit, remaining: options.limit - 1, resetAt };
  }

  if (existing.count >= options.limit) {
    return { allowed: false, limit: options.limit, remaining: 0, resetAt: existing.resetAt };
  }

  existing.count += 1;
  return {
    allowed: true,
    limit: options.limit,
    remaining: options.limit - existing.count,
    resetAt: existing.resetAt,
  };
}

// Test-only: buckets are module-level state that would otherwise leak
// between test cases.
export function resetRateLimits(): void {
  buckets.clear();
}

// Named limits used across the app. Centralized so the numbers are easy to
// audit and tune in one place.
export const RATE_LIMITS = {
  // Sign-in: keyed by the *target* email (see checkAuthRateLimit), not IP —
  // this is credential-stuffing protection against one account, and stays
  // effective even if an attacker rotates source IPs. A shared office IP
  // signing in as many different legitimate users never collides.
  signInAttempt: { limit: 8, windowMs: 10 * 60_000 },
  // Sign-up: no secret to guess, so this bounds spam/resource abuse rather
  // than brute force — keyed by IP, generous enough for real bursts (a
  // school move-in week, or this app's own e2e suite creating dozens of
  // accounts from one machine).
  signUpAttempt: { limit: 100, windowMs: 5 * 60_000 },
  // Public share pages: keep anonymous scraping/abuse cheap to block
  // without punishing a normal viewer refreshing the page.
  shareView: { limit: 60, windowMs: 60_000 },
  // Merchant click-through redirect.
  merchantClick: { limit: 60, windowMs: 60_000 },
  // Room photo uploads: generous enough for a real intake session, tight
  // enough to bound storage abuse from a single source.
  imageUpload: { limit: 40, windowMs: 60_000 },
} as const satisfies Record<string, RateLimitOptions>;
