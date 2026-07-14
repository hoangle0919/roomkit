// Proxy (Next 16's renamed middleware) runs in the Node.js runtime by
// default, in the same process as route handlers — so the in-memory rate
// limiter below shares the same single-instance boundary documented in
// src/lib/security/rate-limit.ts, not a separately-deployed edge network.
//
// Three concerns live here because they all need to run before a page
// renders and need full control over the response:
//  1. CSP nonce + security headers on every page response.
//  2. Optimistic auth redirect for /dashboard and /admin (UX only — the
//     authoritative check is requireUser/requireAdmin, which hit Postgres).
//  3. Rate limiting on the two public, unauthenticated, abuse-prone routes
//     (share pages and merchant click-throughs) that aren't behind a route
//     handler that could otherwise carry this check.

import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/types";
import { clientIpFromHeaders } from "@/lib/security/client-ip";
import { RATE_LIMITS, rateLimit } from "@/lib/security/rate-limit";

function hasAnySessionCookie(request: NextRequest): boolean {
  if (request.cookies.has(SESSION_COOKIE)) return true;
  // Supabase SSR cookies are prefixed sb-<project-ref>-auth-token.
  return request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));
}

function buildCsp(nonce: string): string {
  const isDev = process.env.NODE_ENV === "development";
  return [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // No nonce here: the app sets React inline `style={{...}}` props (color
    // swatches, upload progress bars) on plain DOM nodes, which can't carry
    // a nonce attribute. A style-src nonce would silently disable
    // 'unsafe-inline' per spec and break those — see docs/THREAT_MODEL.md.
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' blob: data:`,
    `font-src 'self'`,
    `connect-src 'self'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    `upgrade-insecure-requests`,
  ].join("; ");
}

function tooManyRequests(resetAt: number): NextResponse {
  const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
  return new NextResponse("Too many requests. Please try again shortly.", {
    status: 429,
    headers: { "Retry-After": String(retryAfterSeconds) },
  });
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const ip = clientIpFromHeaders(request.headers);

  // Merchant click-through: no page render, just rate limit + pass through.
  if (pathname.startsWith("/api/out/")) {
    const result = rateLimit(`out:${ip}`, RATE_LIMITS.merchantClick);
    if (!result.allowed) return tooManyRequests(result.resetAt);
    return NextResponse.next();
  }

  // Public share pages: rate limit before the page renders.
  if (pathname.startsWith("/share/")) {
    const result = rateLimit(`share:${ip}`, RATE_LIMITS.shareView);
    if (!result.allowed) return tooManyRequests(result.resetAt);
  }

  const protectedPath = pathname.startsWith("/dashboard") || pathname.startsWith("/admin");
  if (protectedPath && !hasAnySessionCookie(request)) {
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    // Pages only (CSP nonce + auth-gate + share-view throttle). Excluding
    // /api/** here matters beyond routing: Next 16 buffers the full request
    // body (10MB default) for anything that passes through proxy, which
    // silently truncated the image-upload route's multipart body and broke
    // its own 413 check before this exclusion was added.
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    // Merchant click-through: no page render, just the rate-limit check —
    // narrow enough that it never touches the request body.
    "/api/out/:path*",
  ],
};
