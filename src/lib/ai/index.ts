import { serverEnv } from "@/lib/env";
import { createAnthropicTextProvider } from "./anthropic";
import { mockTextProvider } from "./mock";
import type { TextModelProvider } from "./provider";

let anthropicProvider: TextModelProvider | null = null;

export function textProvider(): TextModelProvider {
  if (serverEnv().AI_PROVIDER === "anthropic") {
    // Env validation already requires ANTHROPIC_API_KEY on this branch.
    anthropicProvider ??= createAnthropicTextProvider();
    return anthropicProvider;
  }
  return mockTextProvider;
}
