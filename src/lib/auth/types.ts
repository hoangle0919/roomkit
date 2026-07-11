// Auth provider boundary. Two implementations: `local` (full email/password
// backend against PostgreSQL — the development and e2e default) and
// `supabase` (production). The application NEVER reads roles from the
// provider: authorization comes from the User.role column in PostgreSQL.

export interface AuthIdentity {
  // Stable identifier issued by the provider (AuthCredential.id locally,
  // Supabase user id in production). Maps to User.authId.
  authId: string;
  email: string;
}

export type AuthResult =
  | { ok: true; identity: AuthIdentity }
  | { ok: false; error: string };

export interface AuthProviderPort {
  readonly name: "local" | "supabase";
  signUp(email: string, password: string): Promise<AuthResult>;
  signIn(email: string, password: string): Promise<AuthResult>;
  signOut(): Promise<void>;
  // Resolve the current request's identity from cookies; null when signed out.
  getIdentity(): Promise<AuthIdentity | null>;
}

export const SESSION_COOKIE = "roomkit_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
