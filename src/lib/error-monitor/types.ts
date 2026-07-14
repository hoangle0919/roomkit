// Error-monitoring provider boundary, same shape as auth/storage/AI: one
// interface, a fully working local default, a production adapter gated
// behind an env var. See docs/ERROR_MONITORING.md.

export interface ErrorContext {
  route?: string;
  userId?: string;
  projectId?: string;
  jobId?: string;
  [key: string]: string | number | boolean | undefined;
}

export interface ErrorMonitorPort {
  readonly name: "console" | "sentry";
  captureException(error: unknown, context?: ErrorContext): void;
}
