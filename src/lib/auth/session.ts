// Server-side session access and authorization helpers.
//
// The security-critical property: the application role is read from the
// User row in PostgreSQL on every check. Nothing the browser sends — and
// nothing stored in auth-provider metadata — can grant ADMIN.

import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { authProvider } from "@/lib/auth";
import type { AuthIdentity } from "@/lib/auth/types";
import { prisma } from "@/lib/db";
import { log } from "@/lib/log";
import type { User } from "@/generated/prisma/client";

// Idempotent synchronization between the auth provider's identity and the
// application User row. Safe to call repeatedly and from concurrent
// requests: keyed on the unique authId.
export async function syncUser(identity: AuthIdentity): Promise<User> {
  const existing = await prisma.user.findUnique({
    where: { authId: identity.authId },
  });
  if (existing) {
    if (existing.email !== identity.email && identity.email) {
      return prisma.user.update({
        where: { id: existing.id },
        data: { email: identity.email },
      });
    }
    return existing;
  }
  try {
    const created = await prisma.user.create({
      data: { authId: identity.authId, email: identity.email, role: "USER" },
    });
    log.info("user.created", { userId: created.id });
    return created;
  } catch {
    // Concurrent creation lost the race — the row now exists.
    const raced = await prisma.user.findUnique({
      where: { authId: identity.authId },
    });
    if (raced) return raced;
    throw new Error("User synchronization failed");
  }
}

// Per-request memoized current user (null when signed out or soft-deleted).
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const identity = await authProvider().getIdentity();
  if (!identity) return null;
  const user = await syncUser(identity);
  return user.deletedAt ? null : user;
});

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return user;
}

// Non-admins get a 404 rather than a 403 so the admin surface is not
// discoverable (adversarial test 5).
export async function requireAdmin(): Promise<User> {
  const user = await requireUser();
  if (user.role !== "ADMIN") notFound();
  return user;
}
