// Default sink: structured, redacted logging via the existing log
// foundation. Fully functional — not a stub — just local instead of a
// hosted error-tracking service.

import { log } from "@/lib/log";
import type { ErrorMonitorPort } from "./types";

function toMessage(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) return { message: error.message, stack: error.stack };
  return { message: String(error) };
}

export const consoleErrorMonitor: ErrorMonitorPort = {
  name: "console",
  captureException(error, context) {
    const { message, stack } = toMessage(error);
    log.error("error_monitor.captured", { message, stack, ...context });
  },
};
