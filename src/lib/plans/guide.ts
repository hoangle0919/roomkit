// Deterministic per-product installation and placement text. Shared by the
// mock provider and by the swap flow: when a bundle changes after guide
// generation, the affected steps are regenerated from the same rules, so
// the installation guide can never reference a removed product.

import type { CatalogProduct } from "@/lib/recommendation/types";

export function placementFor(category: string, name: string): string {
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

export function installationFor(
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

export function minutesFor(category: string): number {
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

export function stepForProduct(
  product: CatalogProduct,
  order: number,
): {
  order: number;
  title: string;
  instructions: string;
  productIds: string[];
  toolsNeeded: string[];
  estimatedMinutes: number;
  renterSafe: boolean;
} {
  return {
    order,
    title: `Set up: ${product.name}`,
    instructions: installationFor(
      product.category,
      product.installationType,
      product.name,
    ),
    productIds: [product.id],
    toolsNeeded:
      product.installationType === "TENSION_MOUNTED" ? ["tape measure"] : [],
    estimatedMinutes: minutesFor(product.category),
    renterSafe: !product.requiresDrilling && !product.requiresAdhesive,
  };
}
