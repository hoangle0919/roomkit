"use server";

// Auth server actions. All input is Zod-parsed server-side; browser
// validation is a convenience only.

import { redirect } from "next/navigation";
import { z } from "zod";
import { authProvider } from "@/lib/auth";
import { syncUser } from "@/lib/auth/session";
import { log } from "@/lib/log";

export interface AuthFormState {
  error: string | null;
  fieldErrors?: Partial<Record<"email" | "password", string>>;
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
