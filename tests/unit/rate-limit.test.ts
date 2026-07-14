import { beforeEach, describe, expect, it, vi } from "vitest";
import { rateLimit, resetRateLimits } from "@/lib/security/rate-limit";
import { clientIpFromHeaders } from "@/lib/security/client-ip";
import { isTrustedOrigin } from "@/lib/security/csrf";

beforeEach(() => {
  resetRateLimits();
});

describe("rateLimit", () => {
  it("allows requests up to the limit and blocks the next one", () => {
    const opts = { limit: 3, windowMs: 60_000 };
    expect(rateLimit("k1", opts).allowed).toBe(true);
    expect(rateLimit("k1", opts).allowed).toBe(true);
    const third = rateLimit("k1", opts);
    expect(third.allowed).toBe(true);
    expect(third.remaining).toBe(0);
    const fourth = rateLimit("k1", opts);
    expect(fourth.allowed).toBe(false);
    expect(fourth.remaining).toBe(0);
  });

  it("tracks separate keys independently", () => {
    const opts = { limit: 1, windowMs: 60_000 };
    expect(rateLimit("a", opts).allowed).toBe(true);
    expect(rateLimit("b", opts).allowed).toBe(true);
    expect(rateLimit("a", opts).allowed).toBe(false);
  });

  it("resets after the window elapses", () => {
    vi.useFakeTimers();
    try {
      const opts = { limit: 1, windowMs: 1000 };
      expect(rateLimit("k2", opts).allowed).toBe(true);
      expect(rateLimit("k2", opts).allowed).toBe(false);
      vi.advanceTimersByTime(1001);
      expect(rateLimit("k2", opts).allowed).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports an accurate resetAt for Retry-After calculations", () => {
    const opts = { limit: 1, windowMs: 5000 };
    const first = rateLimit("k3", opts);
    const blocked = rateLimit("k3", opts);
    expect(blocked.resetAt).toBe(first.resetAt);
    expect(blocked.resetAt).toBeGreaterThan(Date.now());
  });
});

describe("clientIpFromHeaders", () => {
  it("prefers the first X-Forwarded-For entry", () => {
    const headers = new Headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" });
    expect(clientIpFromHeaders(headers)).toBe("1.2.3.4");
  });

  it("falls back to X-Real-IP, then unknown", () => {
    expect(clientIpFromHeaders(new Headers({ "x-real-ip": "9.9.9.9" }))).toBe(
      "9.9.9.9",
    );
    expect(clientIpFromHeaders(new Headers())).toBe("unknown");
  });
});

describe("isTrustedOrigin", () => {
  function fakeRequest(host: string, origin: string | null) {
    return {
      headers: new Headers(origin ? { origin } : {}),
      nextUrl: new URL(`http://${host}/api/x`),
    } as unknown as import("next/server").NextRequest;
  }

  it("allows requests with no Origin header", () => {
    expect(isTrustedOrigin(fakeRequest("roomkit.example", null))).toBe(true);
  });

  it("allows a matching same-origin request", () => {
    expect(
      isTrustedOrigin(fakeRequest("roomkit.example", "https://roomkit.example")),
    ).toBe(true);
  });

  it("rejects a cross-site Origin", () => {
    expect(
      isTrustedOrigin(fakeRequest("roomkit.example", "https://evil.example")),
    ).toBe(false);
  });

  it("rejects a malformed Origin header", () => {
    expect(isTrustedOrigin(fakeRequest("roomkit.example", "not-a-url"))).toBe(
      false,
    );
  });
});
