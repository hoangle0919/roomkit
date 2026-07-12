// Image-generation provider boundary. Implementations edit the user's real
// room photo into a concept visualization. Output is always stored separately
// from originals, labeled as an AI concept, and gated on admin approval
// during the beta.

import type { VisualizationPromptSpec } from "@/lib/schemas/ai";

export interface VisualizationRequest {
  projectId: string;
  // Reference to the source room image (private storage key).
  sourceImageKey: string;
  sourceMimeType: string;
  prompt: VisualizationPromptSpec;
  idempotencyKey: string;
  // Where the provider must store its output — always distinct from the
  // original image's key space, so originals can never be overwritten.
  outputKeyPrefix: string;
}

export interface VisualizationSuccess {
  status: "SUCCEEDED";
  // Where the rendered concept was stored (never overwrites the original).
  outputKey: string;
  outputMimeType: string;
  provider: string;
  model: string;
  promptVersion: string;
}

export interface VisualizationFailure {
  status: "FAILED";
  error: string;
  retryable: boolean;
  provider: string;
  model: string;
}

export type VisualizationResult = VisualizationSuccess | VisualizationFailure;

export interface ImageGenerationProvider {
  readonly name: string;
  generateConceptVisualization(
    request: VisualizationRequest,
  ): Promise<VisualizationResult>;
}
