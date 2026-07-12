// Mock visualization provider. Not a placeholder: it exercises the entire
// render path — loads the user's real room photo from private storage,
// applies a deterministic warm concept grade, stamps an unmistakable
// "MOCK CONCEPT" label so nobody can mistake it for a real render, and
// stores the output separately from the original.

import sharp from "sharp";
import { storageProvider } from "@/lib/storage";
import type {
  ImageGenerationProvider,
  VisualizationResult,
} from "./provider";

export const MOCK_IMAGE_MODEL = "roomkit-mock-visualizer-1";

function labelSvg(width: number): Buffer {
  const height = 44;
  return Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${width}" height="${height}" fill="#26231f" opacity="0.85"/>
      <text x="${width / 2}" y="28" text-anchor="middle" fill="#faf7f2"
        font-family="Helvetica, Arial, sans-serif" font-size="16" letter-spacing="1">
        AI CONCEPT VISUALIZATION (MOCK) — NOT AN EXACT GUARANTEE
      </text>
    </svg>`,
  );
}

export const mockImageProvider: ImageGenerationProvider = {
  name: "mock",

  async generateConceptVisualization(request): Promise<VisualizationResult> {
    const storage = storageProvider();
    const source = await storage.get(request.sourceImageKey);
    if (!source) {
      return {
        status: "FAILED",
        error: `Source image ${request.sourceImageKey} not found`,
        retryable: false,
        provider: "mock",
        model: MOCK_IMAGE_MODEL,
      };
    }

    try {
      const base = sharp(source.data);
      const metadata = await base.metadata();
      const width = metadata.width ?? 800;

      // Deterministic warm "concept" grade over the user's actual room —
      // geometry is trivially preserved because it IS the original photo.
      const rendered = await base
        .modulate({ brightness: 1.05, saturation: 1.12 })
        .tint({ r: 248, g: 240, b: 226 })
        .composite([
          { input: labelSvg(width), gravity: "south" },
        ])
        .webp({ quality: 85 })
        .toBuffer();

      const outputKey = `${request.outputKeyPrefix}/concept.webp`;
      await storage.put(outputKey, rendered, "image/webp");

      return {
        status: "SUCCEEDED",
        outputKey,
        outputMimeType: "image/webp",
        provider: "mock",
        model: MOCK_IMAGE_MODEL,
        promptVersion: "mock-render-1",
      };
    } catch (error) {
      return {
        status: "FAILED",
        error: error instanceof Error ? error.message : String(error),
        retryable: true,
        provider: "mock",
        model: MOCK_IMAGE_MODEL,
      };
    }
  },
};
