import { serverEnv } from "@/lib/env";
import { localAuthProvider } from "./local";
import { supabaseAuthProvider } from "./supabase";
import type { AuthProviderPort } from "./types";

export function authProvider(): AuthProviderPort {
  return serverEnv().AUTH_PROVIDER === "supabase"
    ? supabaseAuthProvider
    : localAuthProvider;
}
