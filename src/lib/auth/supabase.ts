// Supabase auth adapter (AUTH_PROVIDER=supabase). Requires
// NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY — enforced by
// src/lib/env.ts. Identity comes from supabase.auth.getUser() (server
// verified); application roles still live exclusively in PostgreSQL.

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { serverEnv } from "@/lib/env";
import type { AuthProviderPort, AuthResult } from "./types";

async function supabaseServerClient() {
  const env = serverEnv();
  const cookieStore = await cookies();
  return createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL as string,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        },
      },
    },
  );
}

export const supabaseAuthProvider: AuthProviderPort = {
  name: "supabase",

  async signUp(email, password): Promise<AuthResult> {
    const supabase = await supabaseServerClient();
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error || !data.user) {
      return { ok: false, error: error?.message ?? "Sign-up failed." };
    }
    return {
      ok: true,
      identity: { authId: data.user.id, email: data.user.email ?? email },
    };
  },

  async signIn(email, password): Promise<AuthResult> {
    const supabase = await supabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error || !data.user) {
      return { ok: false, error: "Incorrect email or password." };
    }
    return {
      ok: true,
      identity: { authId: data.user.id, email: data.user.email ?? email },
    };
  },

  async signOut(): Promise<void> {
    const supabase = await supabaseServerClient();
    await supabase.auth.signOut();
  },

  async getIdentity() {
    const supabase = await supabaseServerClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    return { authId: data.user.id, email: data.user.email ?? "" };
  },
};
