// Optimistic route protection (Next 16 proxy — the renamed middleware).
// This is a UX-level redirect only: it checks cookie *presence*, never
// validity. The authoritative checks are requireUser/requireAdmin in
// src/lib/auth/session.ts, which hit PostgreSQL on every request.

import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/types";

function hasAnySessionCookie(request: NextRequest): boolean {
  if (request.cookies.has(SESSION_COOKIE)) return true;
  // Supabase SSR cookies are prefixed sb-<project-ref>-auth-token.
  return request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));
}

export function proxy(request: NextRequest) {
  if (!hasAnySessionCookie(request)) {
    const signIn = new URL("/sign-in", request.url);
    return NextResponse.redirect(signIn);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/admin/:path*"],
};
