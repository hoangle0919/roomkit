import { serverEnv } from "@/lib/env";
import { mockTextProvider } from "./mock";
import type { TextModelProvider } from "./provider";

export function textProvider(): TextModelProvider {
  if (serverEnv().AI_PROVIDER === "anthropic") {
    // The production adapter lands in Milestone 9; env validation already
    // requires ANTHROPIC_API_KEY when this branch is selected.
    throw new Error(
      "AI_PROVIDER=anthropic is not implemented yet (Milestone 9). Use mock.",
    );
  }
  return mockTextProvider;
}
