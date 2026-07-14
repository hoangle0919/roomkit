"use server";

// Bridge for client-side error boundaries (error.tsx, global-error.tsx) to
// reach the server-side error-monitor abstraction — the browser has no
// direct access to it.

import { errorMonitor } from "@/lib/error-monitor";

export async function reportClientError(
  message: string,
  digest?: string,
): Promise<void> {
  errorMonitor().captureException(new Error(message), {
    source: "client_boundary",
    digest,
  });
}
