// Local auth provider: a complete email/password backend against
// PostgreSQL. This is the development/e2e default, not a stub — passwords
// are scrypt-hashed, sessions are server-side rows keyed by a SHA-256 of
// the cookie token. Never deploy it to the public internet
// (see docs/DEPLOYMENT.md).

import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from "./crypto";
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  type AuthProviderPort,
  type AuthResult,
} from "./types";

async function setSessionCookie(token: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: serverEnv().NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

async function createSession(credentialId: string): Promise<string> {
  const token = generateSessionToken();
  await prisma.authSession.create({
    data: {
      credentialId,
      tokenHash: hashSessionToken(token),
      expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
    },
  });
  return token;
}

export const localAuthProvider: AuthProviderPort = {
  name: "local",

  async signUp(email, password): Promise<AuthResult> {
    const normalized = email.trim().toLowerCase();
    const existing = await prisma.authCredential.findUnique({
      where: { email: normalized },
      select: { id: true },
    });
    if (existing) {
      return { ok: false, error: "An account with this email already exists." };
    }
    const credential = await prisma.authCredential.create({
      data: { email: normalized, passwordHash: hashPassword(password) },
    });
    await setSessionCookie(await createSession(credential.id));
    return {
      ok: true,
      identity: { authId: credential.id, email: credential.email },
    };
  },

  async signIn(email, password): Promise<AuthResult> {
    const normalized = email.trim().toLowerCase();
    const credential = await prisma.authCredential.findUnique({
      where: { email: normalized },
    });
    // Uniform error: never reveal whether the email exists.
    if (!credential || !verifyPassword(password, credential.passwordHash)) {
      return { ok: false, error: "Incorrect email or password." };
    }
    await setSessionCookie(await createSession(credential.id));
    return {
      ok: true,
      identity: { authId: credential.id, email: credential.email },
    };
  },

  async signOut(): Promise<void> {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE)?.value;
    if (token) {
      await prisma.authSession.deleteMany({
        where: { tokenHash: hashSessionToken(token) },
      });
    }
    store.delete(SESSION_COOKIE);
  },

  async getIdentity() {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE)?.value;
    if (!token) return null;
    const session = await prisma.authSession.findUnique({
      where: { tokenHash: hashSessionToken(token) },
      include: { credential: { select: { id: true, email: true } } },
    });
    if (!session || session.expiresAt < new Date()) return null;
    return { authId: session.credential.id, email: session.credential.email };
  },
};
