import { serverEnv } from "@/lib/env";
import { mockImageProvider } from "./mock";
import type { ImageGenerationProvider } from "./provider";

export function imageProvider(): ImageGenerationProvider {
  if (serverEnv().IMAGE_PROVIDER === "gemini") {
    // Documented limitation: a production image-editing adapter is not yet
    // implemented (no verifiable API surface available in this environment).
    // The boundary is in place; see docs/AI_PROVIDERS.md → Visualization.
    throw new Error(
      "IMAGE_PROVIDER=gemini is not implemented yet — use mock (see docs/AI_PROVIDERS.md).",
    );
  }
  return mockImageProvider;
}
