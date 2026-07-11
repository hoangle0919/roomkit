// Text-model provider boundary. Every AI call in ROOMKIT goes through this
// interface; implementations must return schema-validated structured data.
// Providers assist with analysis, strategy, and explanation — they never
// decide product eligibility and never mutate published plans.

import type {
  DesignStrategy,
  InstallationPlan,
  NormalizedRoomProfile,
  RoomAnalysis,
  BundleExplanation,
  ConstraintReview,
  VisualizationPromptSpec,
} from "@/lib/schemas/ai";
import type { ScoringContext, ProposedBundle } from "@/lib/recommendation/types";

export interface ProviderMeta {
  provider: string;
  model: string;
  promptVersion: string;
}

export interface ProviderResult<T> {
  data: T;
  meta: ProviderMeta;
}

export interface RoomImageRef {
  imageId: string;
  // Short-lived signed URL or local path, resolved just before the call.
  uri: string;
  mimeType: string;
}

export interface TextModelProvider {
  readonly name: string;

  normalizeRoomProfile(input: {
    intake: ScoringContext;
    notes: string | null;
  }): Promise<ProviderResult<NormalizedRoomProfile>>;

  analyzeRoomPhotos(input: {
    profile: NormalizedRoomProfile;
    images: RoomImageRef[];
  }): Promise<ProviderResult<RoomAnalysis>>;

  generateDesignStrategy(input: {
    profile: NormalizedRoomProfile;
    analysis: RoomAnalysis;
  }): Promise<ProviderResult<DesignStrategy>>;

  explainBundle(input: {
    profile: NormalizedRoomProfile;
    strategy: DesignStrategy;
    bundle: ProposedBundle;
  }): Promise<ProviderResult<BundleExplanation>>;

  generateInstallationPlan(input: {
    profile: NormalizedRoomProfile;
    analysis: RoomAnalysis;
    bundle: ProposedBundle;
  }): Promise<ProviderResult<InstallationPlan>>;

  reviewConstraints(input: {
    profile: NormalizedRoomProfile;
    bundle: ProposedBundle;
    // Deterministic validation already ran; the model may only add warnings,
    // never approve something validation rejected.
    deterministicViolations: string[];
  }): Promise<ProviderResult<ConstraintReview>>;

  buildVisualizationPrompt(input: {
    profile: NormalizedRoomProfile;
    analysis: RoomAnalysis;
    strategy: DesignStrategy;
    bundle: ProposedBundle;
  }): Promise<ProviderResult<VisualizationPromptSpec>>;
}
