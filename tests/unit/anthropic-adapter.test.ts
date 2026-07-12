import { beforeAll, describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { buildBundle } from "@/lib/recommendation/bundle";
import { makeProduct, makeScoringContext } from "./helpers";

process.env.DATABASE_URL ??= "postgresql://test@localhost:5432/roomkit_test";
process.env.AUTH_SECRET ??= "unit-test-secret-0123456789abcdef012345";
process.env.AI_PROVIDER = "anthropic";
process.env.ANTHROPIC_API_KEY = "sk-ant-unit-test-not-a-real-key";

let createAnthropicTextProvider: typeof import("@/lib/ai/anthropic").createAnthropicTextProvider;
let ProviderRefusalError: typeof import("@/lib/ai/anthropic").ProviderRefusalError;
let mockProvider: typeof import("@/lib/ai/mock").mockTextProvider;

beforeAll(async () => {
  const adapter = await import("@/lib/ai/anthropic");
  createAnthropicTextProvider = adapter.createAnthropicTextProvider;
  ProviderRefusalError = adapter.ProviderRefusalError;
  mockProvider = (await import("@/lib/ai/mock")).mockTextProvider;
});

function fakeClient(
  respond: (params: Record<string, unknown>) => {
    stop_reason?: string;
    parsed_output?: unknown;
  },
) {
  const parse = vi.fn(async (params: Record<string, unknown>) => {
    const result = respond(params);
    return {
      stop_reason: result.stop_reason ?? "end_turn",
      parsed_output: result.parsed_output ?? null,
      usage: { input_tokens: 100, output_tokens: 50 },
    };
  });
  return { client: { messages: { parse } } as unknown as Anthropic, parse };
}

const ctx = makeScoringContext({
  budgetCents: 30_000,
  styles: ["JAPANDI"],
  priorities: ["BETTER_LIGHTING"],
  restrictions: ["NO_DRILLING"],
});

async function fixtures() {
  const profile = (
    await mockProvider.normalizeRoomProfile({ intake: ctx, notes: null })
  ).data;
  const analysis = (
    await mockProvider.analyzeRoomPhotos({
      profile,
      images: [{ imageId: "i1", uri: "/x", mimeType: "image/jpeg" }],
    })
  ).data;
  const strategy = (
    await mockProvider.generateDesignStrategy({ profile, analysis })
  ).data;
  const bundle = buildBundle(
    [makeProduct({ id: "lamp", slug: "lamp", priceCents: 3000 })],
    ctx,
  );
  return { profile, analysis, strategy, bundle };
}

describe("anthropic adapter", () => {
  it("sends schema-constrained requests and returns validated data", async () => {
    const { profile, analysis } = await fixtures();
    const strategyFixture = (
      await mockProvider.generateDesignStrategy({ profile, analysis })
    ).data;

    const { client, parse } = fakeClient(() => ({
      parsed_output: strategyFixture,
    }));
    const provider = createAnthropicTextProvider({ client });

    const result = await provider.generateDesignStrategy({
      profile,
      analysis,
    });
    expect(result.data.conceptTitle).toBe(strategyFixture.conceptTitle);
    expect(result.meta.provider).toBe("anthropic");
    expect(result.meta.model).toBe("claude-opus-4-8");
    expect(result.meta.promptVersion).toBeTruthy();

    const params = parse.mock.calls[0][0] as Record<string, unknown>;
    expect(params.model).toBe("claude-opus-4-8");
    expect(params.thinking).toEqual({ type: "adaptive" });
    expect(params.output_config).toBeDefined();
    expect(params.max_tokens).toBeLessThanOrEqual(16_000);
    // The non-negotiable system rules ride on every call.
    const system = params.system as { text: string }[];
    expect(system[0].text).toContain("never decide whether a product is eligible");
  });

  it("surfaces refusals as typed errors (no content read)", async () => {
    const { profile, analysis } = await fixtures();
    const { client } = fakeClient(() => ({ stop_reason: "refusal" }));
    const provider = createAnthropicTextProvider({ client });
    await expect(
      provider.generateDesignStrategy({ profile, analysis }),
    ).rejects.toThrow(ProviderRefusalError);
  });

  it("fails loudly when output cannot be parsed against the schema", async () => {
    const { profile, analysis } = await fixtures();
    const { client } = fakeClient(() => ({ parsed_output: null }));
    const provider = createAnthropicTextProvider({ client });
    await expect(
      provider.generateDesignStrategy({ profile, analysis }),
    ).rejects.toThrow(/schema validation/);
  });

  it("passes room photos as base64 image blocks via the injected loader", async () => {
    const { profile } = await fixtures();
    const analysisFixture = (
      await mockProvider.analyzeRoomPhotos({
        profile,
        images: [{ imageId: "i1", uri: "/x", mimeType: "image/jpeg" }],
      })
    ).data;

    const { client, parse } = fakeClient(() => ({
      parsed_output: analysisFixture,
    }));
    const loadImage = vi.fn(async () => ({
      data: Buffer.from("fake-image-bytes"),
      mediaType: "image/jpeg",
    }));
    const provider = createAnthropicTextProvider({ client, loadImage });

    await provider.analyzeRoomPhotos({
      profile,
      images: [
        { imageId: "img_a", uri: "/signed/a", mimeType: "image/jpeg" },
        { imageId: "img_b", uri: "/signed/b", mimeType: "image/jpeg" },
      ],
    });

    expect(loadImage).toHaveBeenCalledTimes(2);
    const params = parse.mock.calls[0][0] as {
      messages: { content: { type: string }[] }[];
    };
    const blocks = params.messages[0].content;
    expect(blocks.filter((b) => b.type === "image")).toHaveLength(2);
    expect(blocks.at(-1)?.type).toBe("text");
  });

  it("refuses to analyze when no image is readable", async () => {
    const { profile } = await fixtures();
    const { client } = fakeClient(() => ({ parsed_output: {} }));
    const provider = createAnthropicTextProvider({
      client,
      loadImage: async () => null,
    });
    await expect(
      provider.analyzeRoomPhotos({
        profile,
        images: [{ imageId: "gone", uri: "/x", mimeType: "image/jpeg" }],
      }),
    ).rejects.toThrow(/No readable room photos/);
  });

  it("gives the model no eligibility authority: bundle digest carries fixed prices and ids", async () => {
    const { profile, strategy, bundle } = await fixtures();
    const explanationFixture = (
      await mockProvider.explainBundle({ profile, strategy, bundle })
    ).data;

    const { client, parse } = fakeClient(() => ({
      parsed_output: explanationFixture,
    }));
    const provider = createAnthropicTextProvider({ client });
    await provider.explainBundle({ profile, strategy, bundle });

    const params = parse.mock.calls[0][0] as {
      messages: { content: { type: string; text?: string }[] }[];
      system: { text: string }[];
    };
    const text = params.messages[0].content.map((c) => c.text ?? "").join("");
    expect(text).toContain("productId=lamp");
    expect(text).toContain("$30.00");
    expect(params.system.map((s) => s.text).join("")).toContain(
      "Do not add, remove, reprice",
    );
  });
});
