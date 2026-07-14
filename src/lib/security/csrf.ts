// Origin check for state-changing Route Handlers. Server Actions already
// get this for free from Next.js; Route Handlers do not, so any Route
// Handler that mutates state on behalf of a cookie-authenticated session
// must call this. Defense-in-depth alongside the session cookie's
// SameSite=Lax attribute (see src/lib/auth/local.ts), which already blocks
// the cookie from being sent on a cross-site POST.

import type { NextRequest } from "next/server";

export function isTrustedOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  // No Origin header: not a cross-site browser request (e.g. same-origin
  // navigation in older browsers, or a non-browser caller that carries no
  // session cookie to forge in the first place).
  if (!origin) return true;
  try {
    return new URL(origin).host === request.nextUrl.host;
  } catch {
    return false;
  }
}
