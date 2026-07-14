"use server";

// Auth server actions. All input is Zod-parsed server-side; browser
// validation is a convenience only.

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { authProvider } from "@/lib/auth";
import { syncUser } from "@/lib/auth/session";
import { log } from "@/lib/log";
import { clientIpFromHeaders } from "@/lib/security/client-ip";
import { RATE_LIMITS, rateLimit } from "@/lib/security/rate-limit";

export interface AuthFormState {
  error: string | null;
  fieldErrors?: Partial<Record<"email" | "password", string>>;
}

const RATE_LIMIT_MESSAGE = "Too many attempts. Please wait a few minutes and try again.";

// Sign-in is throttled per target email (credential-stuffing protection
// that survives IP rotation and never collides across different accounts).
async function checkSignInRateLimit(email: string): Promise<string | null> {
  const result = rateLimit(`auth:sign_in:${email.toLowerCase()}`, RATE_LIMITS.signInAttempt);
  return result.allowed ? null : RATE_LIMIT_MESSAGE;
}

// Sign-up is throttled per source IP (spam/resource-abuse protection —
// there's no secret to guess, so per-account keying doesn't apply).
async function checkSignUpRateLimit(): Promise<string | null> {
  const ip = clientIpFromHeaders(await headers());
  const result = rateLimit(`auth:sign_up:${ip}`, RATE_LIMITS.signUpAttempt);
  return result.allowed ? null : RATE_LIMIT_MESSAGE;
}

const credentialsSchema = z.object({
  email: z.email("Enter a valid email address").max(254),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password must be at most 72 characters"),
});

function parseCredentials(formData: FormData) {
  return credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
}

function toFieldErrors(
  error: z.ZodError<z.infer<typeof credentialsSchema>>,
): AuthFormState["fieldErrors"] {
  const flat = z.flattenError(error);
  return {
    email: flat.fieldErrors.email?.[0],
    password: flat.fieldErrors.password?.[0],
  };
}

export async function signUpAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const limited = await checkSignUpRateLimit();
  if (limited) return { error: limited };
  const parsed = parseCredentials(formData);
  if (!parsed.success) {
    return { error: null, fieldErrors: toFieldErrors(parsed.error) };
  }
  const result = await authProvider().signUp(
    parsed.data.email,
    parsed.data.password,
  );
  if (!result.ok) {
    return { error: result.error };
  }
  await syncUser(result.identity);
  log.info("auth.sign_up", { authId: result.identity.authId });
  redirect("/dashboard");
}

export async function signInAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = parseCredentials(formData);
  if (!parsed.success) {
    return { error: null, fieldErrors: toFieldErrors(parsed.error) };
  }
  const limited = await checkSignInRateLimit(parsed.data.email);
  if (limited) return { error: limited };
  const result = await authProvider().signIn(
    parsed.data.email,
    parsed.data.password,
  );
  if (!result.ok) {
    return { error: result.error };
  }
  await syncUser(result.identity);
  log.info("auth.sign_in", { authId: result.identity.authId });
  redirect("/dashboard");
}

export async function signOutAction(): Promise<void> {
  await authProvider().signOut();
  redirect("/");
}
