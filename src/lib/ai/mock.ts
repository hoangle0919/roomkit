// Deterministic mock text provider. Runs the entire product with no paid
// credentials: outputs are derived from the actual project inputs (styles,
// priorities, bundle contents) through a seeded PRNG, so runs are
// reproducible and schema-valid — never lorem ipsum.

import type { Style } from "@/lib/domain/enums";
import { PRIORITY_LABELS, STYLE_LABELS } from "@/lib/domain/enums";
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
import type { ProviderMeta, TextModelProvider } from "./provider";

const MOCK_MODEL = "roomkit-mock-1";

function meta(): ProviderMeta {
  return { provider: "mock", model: MOCK_MODEL, promptVersion: PROMPT_VERSION };
}

// mulberry32 — tiny deterministic PRNG.
function seededRandom(seedText: string): () => number {
  let seed = 0;
  for (const char of seedText) {
    seed = (seed * 31 + char.charCodeAt(0)) | 0;
  }
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rand: () => number, items: readonly T[]): T {
  return items[Math.floor(rand() * items.length)];
}

const STYLE_PALETTES: Record<
  Style,
  { name: string; hex: string; role: "BASE" | "SURFACE" | "ACCENT" }[]
> = {
  WARM_MINIMAL: [
    { name: "Oat", hex: "#e9e1d3", role: "BASE" },
    { name: "Warm White", hex: "#f6f1e7", role: "SURFACE" },
    { name: "Clay", hex: "#b3684a", role: "ACCENT" },
  ],
  DARK_AMBIENT: [
    { name: "Charcoal", hex: "#2e2c2a", role: "BASE" },
    { name: "Slate", hex: "#4a4a4f", role: "SURFACE" },
    { name: "Amber", hex: "#c98a3d", role: "ACCENT" },
  ],
  JAPANDI: [
    { name: "Rice Paper", hex: "#f2ecdf", role: "BASE" },
    { name: "Ash", hex: "#d8d2c4", role: "SURFACE" },
    { name: "Moss", hex: "#7a7a5c", role: "ACCENT" },
  ],
  SOFT_MODERN: [
    { name: "Fog", hex: "#e8e6e3", role: "BASE" },
    { name: "Putty", hex: "#cfc8bf", role: "SURFACE" },
    { name: "Rust", hex: "#a65b41", role: "ACCENT" },
  ],
  COZY_STUDENT: [
    { name: "Cream", hex: "#f4ead8", role: "BASE" },
    { name: "Honey", hex: "#d9a95f", role: "SURFACE" },
    { name: "Brick", hex: "#9c4a34", role: "ACCENT" },
  ],
  CLEAN_NEUTRAL: [
    { name: "Paper", hex: "#f7f5f0", role: "BASE" },
    { name: "Stone", hex: "#dcd8d0", role: "SURFACE" },
    { name: "Ink", hex: "#3a3a38", role: "ACCENT" },
  ],
};

const TITLE_TEMPLATES = [
  (style: string, room: string) => `${style} ${room} Reset`,
  (style: string, room: string) => `The ${style} ${room}`,
  (style: string, room: string) => `${room}, ${style}`,
];

function roomLabel(roomType: string): string {
  return roomType
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export const mockTextProvider: TextModelProvider = {
  name: "mock",

  async normalizeRoomProfile({ intake, notes }) {
    const data = normalizedRoomProfileSchema.parse({
      roomType: intake.roomType,
      budgetCents: intake.budgetCents,
      dimensionsCm: {
        width: intake.roomWidthCm,
        length: intake.roomLengthCm,
        height: intake.roomHeightCm,
      },
      styles: intake.styles,
      priorities: intake.priorities,
      restrictions: intake.restrictions,
      colorPreferences: intake.colorPreferences,
      retainedFurniture: intake.retainedFurniture.map((item) => ({
        label: item.label,
        slot: item.slot ?? null,
      })),
      normalizedNotes: (notes ?? "").trim().slice(0, 2000),
      clarifications: [],
    });
    return { data, meta: meta() };
  },

  async analyzeRoomPhotos({ profile, images }) {
    const rand = seededRandom(`analysis:${profile.roomType}:${images.length}`);
    const data = roomAnalysisSchema.parse({
      lightingCondition: {
        value: pick(rand, ["DIM", "MODERATE", "BRIGHT"] as const),
        confidence: "MEDIUM",
        source: "MODEL_INFERENCE",
      },
      dominantColors: ["white walls", "wood tones"],
      detectedFixtures: [
        {
          kind: "WINDOW",
          description: "Single window on the long wall",
          confidence: "MEDIUM",
        },
        {
          kind: "DOOR",
          description: "Entry door opposite the window",
          confidence: "HIGH",
        },
        {
          kind: "OUTLET",
          description: "Visible outlet near the desk area",
          confidence: "LOW",
        },
      ],
      detectedFurniture: profile.retainedFurniture.map((item) => ({
        label: item.label,
        appearsRetained: true,
        confidence: "MEDIUM",
      })),
      clutterLevel: {
        value: pick(rand, ["LOW", "MODERATE"] as const),
        confidence: "MEDIUM",
        source: "MODEL_INFERENCE",
      },
      observations: [
        `Analyzed ${images.length} photo${images.length === 1 ? "" : "s"} of the room.`,
        "Walls appear paintable but the plan assumes no painting.",
      ],
      cautions:
        profile.restrictions.length > 0
          ? [
              `Plan constrained by: ${profile.restrictions
                .join(", ")
                .toLowerCase()
                .replace(/_/g, " ")}.`,
            ]
          : [],
    });
    return { data, meta: meta() };
  },

  async generateDesignStrategy({ profile, analysis }) {
    const rand = seededRandom(
      `strategy:${profile.roomType}:${profile.styles.join()}:${profile.budgetCents}`,
    );
    const primaryStyle = profile.styles[0];
    const styleLabel = STYLE_LABELS[primaryStyle];
    const title = pick(rand, TITLE_TEMPLATES)(
      styleLabel,
      roomLabel(profile.roomType),
    );
    const priorityText = profile.priorities
      .map((p) => PRIORITY_LABELS[p].toLowerCase())
      .join(", ");

    const data = designStrategySchema.parse({
      conceptTitle: title.slice(0, 80),
      summary:
        `A ${styleLabel.toLowerCase()} refresh focused on ${priorityText}, ` +
        `working entirely within your $${(profile.budgetCents / 100).toFixed(0)} budget ` +
        `and your rental constraints. The room's ${analysis.lightingCondition.value.toLowerCase()} ` +
        `natural light shapes the lighting plan; every change is fully reversible.`,
      colorPalette: STYLE_PALETTES[primaryStyle],
      lightingPlan:
        analysis.lightingCondition.value === "BRIGHT"
          ? "Daylight does the daytime work; add warm 2700K accent lighting for evenings, layered at desk and bed level rather than a single overhead source."
          : "Layer three warm light sources at different heights — task light at the desk, ambient glow near the bed, and an accent to lift the darkest corner.",
      layoutPlan:
        profile.retainedFurniture.length > 0
          ? `Keep ${profile.retainedFurniture.map((f) => f.label).join(", ")} in place; new pieces work around them, keeping the walkway clear and the video-call sightline tidy.`
          : "Anchor the bed on the long wall, define a study zone near the window for daylight, and keep a clear walkway from door to window.",
      focusAreas: profile.priorities.map((p) =>
        PRIORITY_LABELS[p].toLowerCase(),
      ),
      warnings: [],
    });
    return { data, meta: meta() };
  },

  async explainBundle({ profile, strategy, bundle }) {
    const data = bundleExplanationSchema.parse({
      narrative:
        `${strategy.conceptTitle}: ${bundle.items.length} pieces chosen to work together — ` +
        `every item cleared your budget, size, and rental checks before selection. ` +
        `Total: $${(bundle.totalCents / 100).toFixed(2)} of your $${(profile.budgetCents / 100).toFixed(0)} budget.`,
      items: bundle.items.map((item) => ({
        productId: item.product.id,
        rationale:
          `${item.product.name} serves ${item.servesPriority ? PRIORITY_LABELS[item.servesPriority].toLowerCase() : "the overall concept"}` +
          ` and fits the ${STYLE_LABELS[profile.styles[0]].toLowerCase()} direction at $${(item.priceSnapshotCents / 100).toFixed(2)}.`,
        placement: placementFor(item.product.category, item.product.name),
      })),
      suggestions: [],
    });
    return { data, meta: meta() };
  },

  async generateInstallationPlan({ bundle }) {
    const steps = bundle.items.map((item, index) => ({
      order: index + 1,
      title: `Set up: ${item.product.name}`,
      instructions: installationFor(
        item.product.category,
        item.product.installationType,
        item.product.name,
      ),
      productIds: [item.product.id],
      toolsNeeded: item.product.installationType === "TENSION_MOUNTED"
        ? ["tape measure"]
        : [],
      estimatedMinutes: minutesFor(item.product.category),
      renterSafe: !item.product.requiresDrilling && !item.product.requiresAdhesive,
    }));
    const data = installationPlanSchema.parse({
      steps,
      totalEstimatedMinutes: steps.reduce(
        (acc, s) => acc + (s.estimatedMinutes ?? 0),
        0,
      ),
      generalTips: [
        "Unbox everything first and check for damage before assembly.",
        "Photograph the room before you start — useful for move-out condition records.",
      ],
    });
    return { data, meta: meta() };
  },

  async reviewConstraints({ deterministicViolations }) {
    const data = constraintReviewSchema.parse({
      additionalWarnings: [],
      confirmsDeterministicResult: deterministicViolations.length === 0,
      notesForAdmin:
        deterministicViolations.length > 0
          ? ["Deterministic validation reported violations — do not approve."]
          : ["No additional concerns beyond deterministic checks."],
    });
    return { data, meta: meta() };
  },

  async buildVisualizationPrompt({ profile, strategy, bundle }) {
    const data = visualizationPromptSpecSchema.parse({
      basePrompt:
        `Photo-realistic concept of the user's actual ${roomLabel(profile.roomType).toLowerCase()}, ` +
        `restyled as “${strategy.conceptTitle}”. Preserve the room's real geometry and daylight. ` +
        `Add: ${bundle.items.map((i) => i.product.name).join(", ")}.`,
      preserve: [
        "room geometry",
        "doors",
        "windows",
        "closets",
        "permanent fixtures",
        ...profile.retainedFurniture.map((f) => f.label),
      ],
      apply: bundle.items.map(
        (i) => `${i.product.name} — ${placementFor(i.product.category, i.product.name)}`,
      ),
      avoid: ["structural changes", "painted walls", "drilled mounting"],
      styleKeywords: profile.styles
        .map((s) => STYLE_LABELS[s].toLowerCase())
        .concat(["renter-safe", "realistic"])
        .slice(0, 10),
    });
    return { data, meta: meta() };
  },
};

function placementFor(category: string, name: string): string {
  switch (category) {
    case "RUG":
      return "Centered under the main furniture grouping, front legs on the rug.";
    case "LIGHTING":
      return name.toLowerCase().includes("desk")
        ? "On the desk, back-left corner, light angled across the work surface."
        : "Near the darkest corner of the room, plugged into the nearest outlet.";
    case "CURTAIN":
      return "On the window, rod mounted inside the frame (tension, no drilling).";
    case "BEDDING":
      return "On the bed, duvet folded back a third for depth.";
    case "TEXTILE":
      return "Layered on the bed or draped over seating.";
    case "STORAGE":
      return "Against the wall nearest the door, clear of the walkway.";
    case "DESK_ACCESSORY":
      return "On the desk surface, aligned with the monitor line.";
    case "CABLE_MANAGEMENT":
      return "Under the desk, cables routed away from foot space.";
    case "MIRROR":
      return "Leaning against the wall opposite the window to bounce light.";
    case "PLANT":
      return "In the corner visible from the door and on camera.";
    case "DECOR":
      return "At eye level in the video-call background zone.";
    case "POWER":
      return "Beside the desk, cord routed along the wall line.";
    default:
      return "Placed per the layout plan.";
  }
}

function installationFor(
  category: string,
  installationType: string,
  name: string,
): string {
  if (installationType === "TENSION_MOUNTED") {
    return `Measure the opening, extend ${name} slightly past the measurement, and twist to lock in place. No tools, no holes.`;
  }
  if (installationType === "CLAMP_MOUNTED") {
    return `Clamp ${name} to the desk edge and tighten by hand until snug — no screws into the surface.`;
  }
  if (category === "RUG") {
    return `Clear the floor, unroll ${name}, and let it flatten for a day; the non-slip backing needs no tape.`;
  }
  if (category === "LIGHTING") {
    return `Place ${name} per the placement note and route the cord along the wall to the nearest outlet.`;
  }
  return `Unpack ${name} and position it per the placement note; no permanent mounting required.`;
}

function minutesFor(category: string): number {
  switch (category) {
    case "FURNITURE":
      return 45;
    case "STORAGE":
      return 25;
    case "CURTAIN":
      return 20;
    default:
      return 10;
  }
}
