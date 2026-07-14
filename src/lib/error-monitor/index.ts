import { serverEnv } from "@/lib/env";
import { consoleErrorMonitor } from "./console";
import type { ErrorMonitorPort } from "./types";

export type { ErrorContext, ErrorMonitorPort } from "./types";

export function errorMonitor(): ErrorMonitorPort {
  if (serverEnv().ERROR_MONITOR_PROVIDER === "sentry") {
    // Documented limitation: a hosted Sentry adapter is not implemented (no
    // verifiable DSN/SDK surface available in this environment). The
    // boundary is in place; see docs/ERROR_MONITORING.md for the real
    // integration this would call (Sentry.captureException).
    throw new Error(
      "ERROR_MONITOR_PROVIDER=sentry is not implemented yet — use console (see docs/ERROR_MONITORING.md).",
    );
  }
  return consoleErrorMonitor;
}
