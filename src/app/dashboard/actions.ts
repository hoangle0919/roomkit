"use server";

import { redirect } from "next/navigation";
import { trackEvent } from "@/lib/analytics";
import { authProvider } from "@/lib/auth";
import { requireUser } from "@/lib/auth/session";
import { deleteAccountDeep } from "@/lib/deletion";

export async function deleteAccountAction(): Promise<void> {
  const user = await requireUser();
  await deleteAccountDeep(user.id);
  trackEvent("account.deleted");
  // Best-effort provider sign-out; the credential row is already gone.
  try {
    await authProvider().signOut();
  } catch {
    // Session cleanup is cosmetic at this point.
  }
  redirect("/");
}
