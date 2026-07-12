// Production text-model adapter (AI_PROVIDER=anthropic), behind the same
// TextModelProvider boundary as the mock. Design constraints:
//
//  - Structured outputs (`output_config.format`) enforce the JSON schema
//    server-side; parsed output is re-validated with our Zod schemas via
//    the SDK's parse helper. Raw model text is never rendered or persisted.
//  - The model has no authority over eligibility: it only sees products the
//    deterministic engine already selected, and its outputs feed schemas
//    with no priced or eligibility-bearing fields.
//  - Timeouts, retries, and cost-aware max_tokens per stage; refusal stop
//    reasons are surfaced as typed errors. Secrets never leave env.

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { serverEnv } from "@/lib/env";
import { log } from "@/lib/log";
import {
  bundleExplanationSchema,
  constraintReviewSchema,
  designStrategySchema,
  installationPlanSchema,
  normalizedRoomProfileSchema,
  PROMPT_VERSION,
  roomAnalysisSchema,
  visualizationPromptSpecSchema,
} from "@/lib/schemas/ai";
import type { ProposedBundle } from "@/lib/recommendation/types";
import type {
  ProviderMeta,
  RoomImageRef,
  TextModelProvider,
} from "./provider";

const REQUEST_TIMEOUT_MS = 120_000;
const MAX_RETRIES = 2; // SDK-level: connection errors, 408/409/429/5xx

export class ProviderRefusalError extends Error {
  constructor(stage: string) {
    super(`Model declined to answer during ${stage}`);
    this.name = "ProviderRefusalError";
  }
}

export interface AnthropicAdapterDeps {
  client?: Anthropic;
  // Resolves a room image to raw bytes for vision input. Injected so tests
  // never touch storage; the default implementation reads private storage.
  loadImage?: (
    ref: RoomImageRef,
  ) => Promise<{ data: Buffer; mediaType: string } | null>;
}

async function defaultLoadImage(ref: RoomImageRef) {
  // Lazy imports keep the adapter loadable in unit tests without a DB.
  const { prisma } = await import("@/lib/db");
  const { storageProvider } = await import("@/lib/storage");
  const image = await prisma.projectImage.findFirst({
    where: { id: ref.imageId, deletedAt: null, status: "READY" },
    select: { objectKey: true, mimeType: true },
  });
  if (!image) return null;
  const object = await storageProvider().get(image.objectKey);
  if (!object) return null;
  return { data: object.data, mediaType: image.mimeType };
}

const SYSTEM_PREAMBLE = `You are ROOMKIT's design engine. ROOMKIT creates renter-safe room
transformations for students and people in small spaces.

Non-negotiable rules:
- You never decide whether a product is eligible; deterministic application
  logic already filtered and validated every product you are shown. Do not
  suggest products outside the provided bundle, do not change prices or
  quantities, and never propose drilling, adhesive, painting, or anything
  that conflicts with the user's stated restrictions.
- Distinguish user facts from your inferences. Facts come from the intake;
  anything you conclude from photos is an inference and must carry a
  confidence level where the schema provides one.
- Be realistic and specific. No exaggerated claims, no invented
  measurements, no guarantees about exact product appearance.`;

function supportedMediaType(
  mediaType: string,
): "image/jpeg" | "image/png" | "image/webp" | "image/gif" {
  switch (mediaType) {
    case "image/png":
      return "image/png";
    case "image/webp":
      return "image/webp";
    case "image/gif":
      return "image/gif";
    default:
      return "image/jpeg";
  }
}

function bundleDigest(bundle: ProposedBundle): string {
  const lines = bundle.items.map(
    (item) =>
      `- productId=${item.product.id} | ${item.product.name} | ${item.product.category} | ` +
      `$${(item.priceSnapshotCents / 100).toFixed(2)} x${item.quantity} | ${item.role} | ` +
      `install=${item.product.installationType} | ` +
      `${item.product.widthCm ?? "?"}x${item.product.depthCm ?? "?"}x${item.product.heightCm ?? "?"}cm` +
      (item.product.description ? ` | ${item.product.description}` : ""),
  );
  return `${lines.join("\n")}\nTotal: $${(bundle.totalCents / 100).toFixed(2)}; remaining budget: $${(bundle.remainingBudgetCents / 100).toFixed(2)}`;
}

export function createAnthropicTextProvider(
  deps: AnthropicAdapterDeps = {},
): TextModelProvider {
  const env = serverEnv();
  const model = env.AI_MODEL;
  const client =
    deps.client ??
    new Anthropic({
      apiKey: env.ANTHROPIC_API_KEY,
      timeout: REQUEST_TIMEOUT_MS,
      maxRetries: MAX_RETRIES,
    });
  const loadImage = deps.loadImage ?? defaultLoadImage;

  const meta = (): ProviderMeta => ({
    provider: "anthropic",
    model,
    promptVersion: PROMPT_VERSION,
  });

  // One structured call: schema-enforced output + Zod validation via the
  // SDK parse helper, refusal handling, and cost-aware token caps.
  async function structured<Schema extends z.ZodType>(options: {
    stage: string;
    schema: Schema;
    instructions: string;
    content: Anthropic.ContentBlockParam[];
    maxTokens: number;
  }): Promise<z.infer<Schema>> {
    const response = await client.messages.parse({
      model,
      max_tokens: options.maxTokens,
      thinking: { type: "adaptive" },
      system: [
        {
          type: "text",
          text: `${SYSTEM_PREAMBLE}\n\n[prompt-version: ${PROMPT_VERSION}]`,
          cache_control: { type: "ephemeral" },
        },
        { type: "text", text: options.instructions },
      ],
      messages: [{ role: "user", content: options.content }],
      output_config: {
        format: zodOutputFormat(options.schema),
      },
    });

    if (response.stop_reason === "refusal") {
      throw new ProviderRefusalError(options.stage);
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      throw new Error(
        `Provider output failed schema validation for ${options.stage} (stop_reason=${response.stop_reason})`,
      );
    }
    log.debug("anthropic.stage", {
      stage: options.stage,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    });
    return response.parsed_output;
  }

  return {
    name: "anthropic",

    async normalizeRoomProfile({ intake, notes }) {
      const data = await structured({
        stage: "normalize_room_profile",
        schema: normalizedRoomProfileSchema,
        instructions:
          `Normalize the user's intake into the profile schema. Copy user facts ` +
          `verbatim (do not "improve" their numbers or choices). Clean the free-text ` +
          `notes down to design-relevant content only; list anything ambiguous or ` +
          `contradictory in clarifications.`,
        content: [
          {
            type: "text",
            text: JSON.stringify({ intake, notes }, null, 2),
          },
        ],
        maxTokens: 3_000,
      });
      return { data, meta: meta() };
    },

    async analyzeRoomPhotos({ profile, images }) {
      const content: Anthropic.ContentBlockParam[] = [];
      let loaded = 0;
      for (const ref of images) {
        const image = await loadImage(ref);
        if (!image) continue;
        loaded += 1;
        content.push({
          type: "image",
          source: {
            type: "base64",
            media_type: supportedMediaType(image.mediaType),
            data: image.data.toString("base64"),
          },
        });
      }
      if (loaded === 0) {
        throw new Error("No readable room photos for analysis");
      }
      content.push({
        type: "text",
        text:
          `These are photos of the user's actual room.\n\nRoom profile (user facts):\n` +
          `${JSON.stringify(profile, null, 2)}\n\nAnalyze the photos per the schema. ` +
          `Everything you observe is a MODEL_INFERENCE with an honest confidence level. ` +
          `Note fixtures (doors, windows, closets, radiators, outlets), furniture that ` +
          `appears to match the user's retained list, lighting conditions, and any ` +
          `cautions that should shape the design.`,
      });
      const data = await structured({
        stage: "room_analysis",
        schema: roomAnalysisSchema,
        instructions:
          "Analyze the room photos. Report only what is visible; never invent detail.",
        content,
        maxTokens: 4_000,
      });
      return { data, meta: meta() };
    },

    async generateDesignStrategy({ profile, analysis }) {
      const data = await structured({
        stage: "design_strategy",
        schema: designStrategySchema,
        instructions:
          `Create a design strategy for this room honoring every restriction. The ` +
          `palette must fit the user's chosen styles; the lighting and layout plans ` +
          `must be achievable without violating any restriction and must respect ` +
          `retained furniture. Keep the concept title short and evocative.`,
        content: [
          {
            type: "text",
            text: JSON.stringify({ profile, analysis }, null, 2),
          },
        ],
        maxTokens: 4_000,
      });
      return { data, meta: meta() };
    },

    async explainBundle({ profile, strategy, bundle }) {
      const data = await structured({
        stage: "bundle_explanation",
        schema: bundleExplanationSchema,
        instructions:
          `Explain the already-validated product bundle. For every item provide a ` +
          `rationale tied to the user's priorities and a concrete placement in the ` +
          `room. Use each item's productId exactly as given. Do not add, remove, ` +
          `reprice, or requantify items.`,
        content: [
          {
            type: "text",
            text:
              `Profile:\n${JSON.stringify(profile, null, 2)}\n\n` +
              `Strategy:\n${JSON.stringify(strategy, null, 2)}\n\n` +
              `Bundle (deterministic, validated):\n${bundleDigest(bundle)}`,
          },
        ],
        maxTokens: 6_000,
      });
      return { data, meta: meta() };
    },

    async generateInstallationPlan({ profile, analysis, bundle }) {
      const data = await structured({
        stage: "installation_plan",
        schema: installationPlanSchema,
        instructions:
          `Write a step-by-step installation guide for the bundle. Every step must ` +
          `be renter-safe unless a product explicitly requires otherwise; reference ` +
          `products by their productId in each step's productIds. Order steps ` +
          `sensibly (clear space, large items, then styling). Realistic time ` +
          `estimates; no tools the products don't need.`,
        content: [
          {
            type: "text",
            text:
              `Profile:\n${JSON.stringify(profile, null, 2)}\n\n` +
              `Room analysis:\n${JSON.stringify(analysis, null, 2)}\n\n` +
              `Bundle:\n${bundleDigest(bundle)}`,
          },
        ],
        maxTokens: 8_000,
      });
      return { data, meta: meta() };
    },

    async reviewConstraints({ profile, bundle, deterministicViolations }) {
      const data = await structured({
        stage: "constraint_review",
        schema: constraintReviewSchema,
        instructions:
          `Review the bundle against the user's constraints as a second pair of ` +
          `eyes. You may only ADD warnings — deterministic validation is ` +
          `authoritative and you can never clear its violations. If deterministic ` +
          `violations are present, confirmsDeterministicResult must be false.`,
        content: [
          {
            type: "text",
            text:
              `Profile:\n${JSON.stringify(profile, null, 2)}\n\n` +
              `Bundle:\n${bundleDigest(bundle)}\n\n` +
              `Deterministic violations: ${JSON.stringify(deterministicViolations)}`,
          },
        ],
        maxTokens: 2_000,
      });
      return { data, meta: meta() };
    },

    async buildVisualizationPrompt({ profile, analysis, strategy, bundle }) {
      const data = await structured({
        stage: "visualization_prompt",
        schema: visualizationPromptSpecSchema,
        instructions:
          `Construct the image-editing prompt spec for a concept visualization of ` +
          `the user's real room. preserve must include the room's geometry, doors, ` +
          `windows, closets, permanent fixtures, and every retained furniture item. ` +
          `apply lists only the bundle products with their placements. avoid must ` +
          `include anything the restrictions forbid.`,
        content: [
          {
            type: "text",
            text:
              `Profile:\n${JSON.stringify(profile, null, 2)}\n\n` +
              `Analysis:\n${JSON.stringify(analysis, null, 2)}\n\n` +
              `Strategy:\n${JSON.stringify(strategy, null, 2)}\n\n` +
              `Bundle:\n${bundleDigest(bundle)}`,
          },
        ],
        maxTokens: 3_000,
      });
      return { data, meta: meta() };
    },
  };
}
