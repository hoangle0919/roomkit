# ROOMKIT — Authentication & Authorization

## Model

Two layers, deliberately separate:

1. **Identity** (who you are) — provided by the auth provider behind
   `src/lib/auth/types.ts` (`AuthProviderPort`). Yields only
   `{ authId, email }`.
2. **Authorization** (what you may do) — the `User.role` column in
   PostgreSQL (`USER` | `ADMIN`). Read on every check by
   `requireUser()` / `requireAdmin()` in `src/lib/auth/session.ts`.

Nothing the browser sends, and nothing stored in auth-provider metadata,
can influence the role. The only way to grant ADMIN is
`npm run make-admin -- <email>` against the database.

## Providers

### `AUTH_PROVIDER=local` (development / e2e default)

A complete email/password backend in `src/lib/auth/local.ts`:

- Passwords: scrypt (N=16384, r=8, p=1), per-hash random 16-byte salt,
  constant-time comparison.
- Sessions: server-side rows (`AuthSession`); the cookie holds a random
  256-bit token, the database stores only its SHA-256. Expiry 30 days.
- Cookie: `roomkit_session`, httpOnly, SameSite=Lax, Secure in production.
- Sign-out deletes the server-side session row and the cookie.
- Uniform sign-in errors: email existence is never revealed.

**Never expose this provider on the public internet.** It exists so the
entire product runs locally with zero third-party dependencies (the primary
dev machine has no Docker, so `supabase start` is not an option).

### `AUTH_PROVIDER=supabase` (production)

`src/lib/auth/supabase.ts` via `@supabase/ssr` (`getAll`/`setAll` cookie
adapter, `auth.getUser()` for server-verified identity). Requires
`NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` (enforced by
`src/lib/env.ts`). Email confirmation settings are managed in the Supabase
dashboard; with confirmation on, `signUp` returns an unconfirmed user and
Supabase drives the confirm flow.

## User synchronization

`syncUser()` (idempotent, race-safe) maps `authId → User` on sign-up,
sign-in, and lazily on any authenticated request, so the app self-heals if
the application database is reset while provider sessions survive. Sync
never touches `role` on existing rows and always creates with `USER`.

## Route protection

- `src/proxy.ts` (Next 16 proxy) redirects requests without a session
  cookie away from `/dashboard` and `/admin` — an optimistic, UX-level
  check only (cookie presence, not validity).
- Authoritative checks happen in pages and server actions via
  `requireUser()` (redirects to `/sign-in`) and `requireAdmin()`
  (returns **404** for non-admins so the admin surface is not
  discoverable).
- Server actions never trust form data for identity or role; they resolve
  both from cookies + PostgreSQL on each invocation.

## Logging

`src/lib/log.ts` redacts keys matching
`token|password|secret|cookie|authorization|signature|apikey` and values
that look like API keys or JWTs. Session tokens and signed URLs are never
logged by design.

## Tests

- Unit: `tests/unit/auth-crypto.test.ts` (scrypt + token handling),
  `tests/unit/log.test.ts` (redaction).
- Integration: `tests/integration/user-sync.test.ts` (idempotency,
  concurrency, role immunity — adversarial test 19 at the data layer).
- E2E: `tests/e2e/auth.spec.ts` (sign-up/sign-in/sign-out, session
  persistence, uniform errors, duplicate sign-up, unauthenticated
  redirects, normal-user-404-on-admin — adversarial test 5).
