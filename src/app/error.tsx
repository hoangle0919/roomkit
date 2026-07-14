"use client";

import { useEffect } from "react";
import { reportClientError } from "./report-client-error";

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Client-side breadcrumb only; server logs carry the full detail.
    console.error("route error", error.digest ?? error.message);
    void reportClientError(error.message, error.digest);
  }, [error]);

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        Something went wrong
      </h1>
      <p className="mt-3 max-w-sm text-sm text-muted">
        An unexpected error occurred. Your data is safe — try again, and if
        it keeps happening we&apos;d like to hear about it.
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-8 rounded-full bg-foreground px-6 py-3 text-sm font-medium text-background transition-opacity hover:opacity-85"
      >
        Try again
      </button>
    </main>
  );
}
