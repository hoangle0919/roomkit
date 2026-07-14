// Environment validation. Imported by server code only — parsing happens
// once at first import and fails fast with a readable message. Secrets never
// reach the client bundle: only NEXT_PUBLIC_* values may be referenced there.

import { z } from "zod";

const serverEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z
    .string()
    .refine(
      (v) => v.startsWith("postgresql://") || v.startsWith("postgres://"),
      "DATABASE_URL must be a postgresql:// connection string",
    ),

  // Provider selection. Everything must run locally with mocks and no paid
  // credentials; real providers are opt-in via env.
  AUTH_PROVIDER: z.enum(["local", "supabase"]).default("local"),
  AI_PROVIDER: z.enum(["mock", "anthropic"]).default("mock"),
  IMAGE_PROVIDER: z.enum(["mock", "gemini"]).default("mock"),
  STORAGE_PROVIDER: z.enum(["local", "supabase"]).default("local"),
  JOB_RUNNER: z.enum(["inline", "worker"]).default("inline"),
  ERROR_MONITOR_PROVIDER: z.enum(["console", "sentry"]).default("console"),

  // Local auth provider: secret for signing session cookies.
  AUTH_SECRET: z.string().min(32).optional(),

  // Supabase (required only when AUTH_PROVIDER or STORAGE_PROVIDER=supabase).
  NEXT_PUBLIC_SUPABASE_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20).optional(),

  // Anthropic (required only when AI_PROVIDER=anthropic).
  ANTHROPIC_API_KEY: z.string().startsWith("sk-ant-").optional(),
  AI_MODEL: z.string().default("claude-opus-4-8"),

  // Local private storage root (STORAGE_PROVIDER=local).
  STORAGE_LOCAL_ROOT: z.string().default("./storage"),
  // Signed URL lifetime in seconds.
  SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),

  NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

function crossValidate(env: ServerEnv): string[] {
  const problems: string[] = [];
  if (env.AUTH_PROVIDER === "local" && !env.AUTH_SECRET) {
    problems.push("AUTH_PROVIDER=local requires AUTH_SECRET (>=32 chars)");
  }
  if (env.AUTH_PROVIDER === "supabase") {
    if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      problems.push(
        "AUTH_PROVIDER=supabase requires NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY",
      );
    }
  }
  if (env.STORAGE_PROVIDER === "supabase" && !env.SUPABASE_SERVICE_ROLE_KEY) {
    problems.push(
      "STORAGE_PROVIDER=supabase requires SUPABASE_SERVICE_ROLE_KEY",
    );
  }
  if (env.AI_PROVIDER === "anthropic" && !env.ANTHROPIC_API_KEY) {
    problems.push("AI_PROVIDER=anthropic requires ANTHROPIC_API_KEY");
  }
  return problems;
}

export function parseServerEnv(
  source: Record<string, string | undefined>,
): ServerEnv {
  const result = serverEnvSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((i) => `  ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment:\n${details}`);
  }
  const problems = crossValidate(result.data);
  if (problems.length > 0) {
    throw new Error(
      `Invalid environment:\n${problems.map((p) => `  ${p}`).join("\n")}`,
    );
  }
  return result.data;
}

let cached: ServerEnv | null = null;

export function serverEnv(): ServerEnv {
  if (!cached) {
    cached = parseServerEnv(process.env);
  }
  return cached;
}
