import { rm } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { VisualizationRequest } from "@/lib/images/provider";

const TEST_ROOT = "./storage/.vitest-visualizer";

let mockImageProvider: typeof import("@/lib/images/mock").mockImageProvider;
let storage: typeof import("@/lib/storage").storageProvider;

beforeAll(async () => {
  process.env.DATABASE_URL = "postgresql://test@localhost:5432/roomkit_test";
  process.env.AUTH_SECRET = "unit-test-secret-0123456789abcdef012345";
  process.env.STORAGE_LOCAL_ROOT = TEST_ROOT;
  mockImageProvider = (await import("@/lib/images/mock")).mockImageProvider;
  storage = (await import("@/lib/storage")).storageProvider;
});

afterAll(async () => {
  await rm(path.resolve(process.cwd(), TEST_ROOT), {
    recursive: true,
    force: true,
  });
});

function request(overrides: Partial<VisualizationRequest> = {}): VisualizationRequest {
  return {
    projectId: "proj1",
    sourceImageKey: "projects/proj1/images/a/original.jpg",
    sourceMimeType: "image/jpeg",
    prompt: {
      basePrompt: "Photo-realistic concept of the room restyled warm minimal.",
      preserve: ["room geometry", "windows"],
      apply: ["Warm Brass Desk Lamp — on the desk"],
      avoid: ["drilling"],
      styleKeywords: ["warm minimal"],
    },
    idempotencyKey: "proj1:v1:render",
    outputKeyPrefix: "projects/proj1/visualizations/v1",
    ...overrides,
  };
}

describe("mock visualization provider", () => {
  it("renders a labeled concept and preserves the original untouched", async () => {
    const source = await sharp({
      create: { width: 800, height: 600, channels: 3, background: "#b8a890" },
    })
      .jpeg()
      .toBuffer();
    await storage().put(
      "projects/proj1/images/a/original.jpg",
      source,
      "image/jpeg",
    );

    const result = await mockImageProvider.generateConceptVisualization(
      request(),
    );
    expect(result.status).toBe("SUCCEEDED");
    if (result.status !== "SUCCEEDED") return;

    // Output stored separately, original bytes untouched.
    expect(result.outputKey).toBe("projects/proj1/visualizations/v1/concept.webp");
    expect(result.outputKey).not.toBe(request().sourceImageKey);
    const original = await storage().get("projects/proj1/images/a/original.jpg");
    expect(original?.data.equals(source)).toBe(true);

    // Output decodes, keeps the source dimensions (geometry preserved).
    const output = await storage().get(result.outputKey);
    expect(output).not.toBeNull();
    const meta = await sharp(output!.data).metadata();
    expect(meta.width).toBe(800);
    expect(meta.height).toBe(600);
    expect(meta.format).toBe("webp");

    // Provenance recorded.
    expect(result.provider).toBe("mock");
    expect(result.model).toBeTruthy();
    expect(result.promptVersion).toBeTruthy();
  });

  it("fails cleanly when the source image is missing", async () => {
    const result = await mockImageProvider.generateConceptVisualization(
      request({ sourceImageKey: "projects/proj1/images/missing/original.jpg" }),
    );
    expect(result.status).toBe("FAILED");
    if (result.status === "FAILED") {
      expect(result.retryable).toBe(false);
      expect(result.error).toMatch(/not found/);
    }
  });
});
