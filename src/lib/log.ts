// Logging foundation. Structured JSON in production, readable lines in dev.
// Redaction is mandatory: session tokens, passwords, cookies, signed URLs,
// and API keys must never reach logs (see docs/THREAT_MODEL.md T6).

type Level = "debug" | "info" | "warn" | "error";

const REDACT_KEY = /token|password|secret|cookie|authorization|signature|apikey|api_key/i;
const REDACT_VALUE = /^(sk-ant-|eyJ|sbp_)/;

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[depth]";
  if (typeof value === "string") {
    return REDACT_VALUE.test(value) ? "[redacted]" : value;
  }
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = REDACT_KEY.test(k) ? "[redacted]" : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

function emit(level: Level, message: string, context?: Record<string, unknown>) {
  const entry = {
    time: new Date().toISOString(),
    level,
    message,
    ...(context ? (redact(context) as Record<string, unknown>) : {}),
  };
  const line =
    process.env.NODE_ENV === "production"
      ? JSON.stringify(entry)
      : `[${entry.level}] ${entry.message}${
          context ? " " + JSON.stringify(redact(context)) : ""
        }`;
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const log = {
  debug: (msg: string, ctx?: Record<string, unknown>) => {
    if (process.env.NODE_ENV !== "production") emit("debug", msg, ctx);
  },
  info: (msg: string, ctx?: Record<string, unknown>) => emit("info", msg, ctx),
  warn: (msg: string, ctx?: Record<string, unknown>) => emit("warn", msg, ctx),
  error: (msg: string, ctx?: Record<string, unknown>) =>
    emit("error", msg, ctx),
};
