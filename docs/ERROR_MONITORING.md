# ROOMKIT — Error Monitoring

## The boundary

All exception reporting goes through `ErrorMonitorPort`
(`src/lib/error-monitor/types.ts`): one method, `captureException(error,
context)`. Callers never touch a specific vendor SDK — the boundary is the
only thing that would change to swap providers.

Wired in today:

- **Job runner** (`src/lib/jobs/index.ts`) — every terminal job failure
  (retries exhausted) reports with `{ jobId, route: "job:<type>" }`.
- **Client error boundaries** (`src/app/error.tsx`,
  `src/app/global-error.tsx`) — report via the `reportClientError` server
  action (`src/app/report-client-error.ts`), since the browser has no
  direct access to server-side code.

Route Handlers and Server Actions that catch and log via `log.error`
(`src/lib/log.ts`) are already captured by the structured log stream; they
don't need a second, separate `errorMonitor()` call unless the failure is
one you'd want paged on (a terminal job failure is; a validated 4xx
response to a malformed request is not).

## Selection

`ERROR_MONITOR_PROVIDER=console` (default) —
`src/lib/error-monitor/console.ts`. Fully functional, not a stub: it logs
through the same redacted, structured `log.error` pipeline everything else
uses, so local dev and CI get real error visibility with zero setup.

`ERROR_MONITOR_PROVIDER=sentry` — **not implemented.** Calling
`errorMonitor()` with this set throws immediately with a message pointing
back here, the same pattern used for `IMAGE_PROVIDER=gemini` in
`docs/AI_PROVIDERS.md`. No verifiable Sentry DSN/SDK surface was available
to build and test a real adapter against in this environment, and the
project doesn't ship fake monitoring that silently drops errors.

### What a real Sentry adapter would do

A production implementation would follow the same shape as
`src/lib/ai/anthropic.ts`:

```ts
// src/lib/error-monitor/sentry.ts (not implemented)
import * as Sentry from "@sentry/nextjs";
import type { ErrorMonitorPort } from "./types";

export const sentryErrorMonitor: ErrorMonitorPort = {
  name: "sentry",
  captureException(error, context) {
    Sentry.captureException(error, { extra: context });
  },
};
```

Wiring it in requires: installing `@sentry/nextjs`, running its setup
wizard (instruments `next.config.ts`, adds `sentry.{client,server,edge}.config.ts`),
setting `SENTRY_DSN` in env validation (`src/lib/env.ts`), and swapping the
`sentry` branch in `src/lib/error-monitor/index.ts` to return
`sentryErrorMonitor` instead of throwing.

## Redaction

`captureException` context values pass through the same shape `log.error`
uses — never put session tokens, passwords, signed URLs, or raw request
bodies in the `context` argument. `src/lib/log.ts`'s `redact()` only
guards the logging path; the error-monitor context is a plain object
handed to whichever sink is active, so keep it to identifiers
(`projectId`, `jobId`, `route`) the way the existing call sites do.
