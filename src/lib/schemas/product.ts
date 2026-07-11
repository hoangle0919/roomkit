// Boundary validation for admin product create/edit and for seed data.

import { z } from "zod";
import {
  FURNITURE_SLOTS,
  INSTALLATION_TYPES,
  PRIORITIES,
  PRODUCT_CATEGORIES,
  ROOM_TYPES,
  STOCK_STATUSES,
  STYLES,
} from "@/lib/domain/enums";

export const productInputSchema = z
  .object({
    slug: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "kebab-case slug required")
      .max(80),
    name: z.string().trim().min(3).max(120),
    active: z.boolean().default(true),
    category: z.enum(PRODUCT_CATEGORIES),
    installationType: z.enum(INSTALLATION_TYPES),
    priceCents: z.int().positive().max(1_000_000),
    currency: z.literal("USD").default("USD"),
    widthCm: z.int().positive().max(1_000).nullable().default(null),
    depthCm: z.int().positive().max(1_000).nullable().default(null),
    heightCm: z.int().positive().max(1_000).nullable().default(null),
    styleTags: z.array(z.enum(STYLES)).default([]),
    roomTags: z.array(z.enum(ROOM_TYPES)).default([]),
    functionTags: z.array(z.enum(PRIORITIES)).default([]),
    colorTags: z.array(z.string().trim().min(1).max(30)).default([]),
    requiresDrilling: z.boolean().default(false),
    requiresAdhesive: z.boolean().default(false),
    isWallMounted: z.boolean().default(false),
    isFloorLamp: z.boolean().default(false),
    outletsRequired: z.int().min(0).max(4).default(0),
    furnitureSlot: z.enum(FURNITURE_SLOTS).nullable().default(null),
    stockStatus: z.enum(STOCK_STATUSES).default("IN_STOCK"),
    estimatedShippingDays: z.int().min(0).max(60).nullable().default(null),
    merchant: z.string().trim().min(2).max(80),
    productUrl: z.url({ protocol: /^https$/ }),
    imageUrl: z.url({ protocol: /^https$/ }).nullable().default(null),
    description: z.string().trim().max(1_000).nullable().default(null),
  })
  .superRefine((product, ctx) => {
    // Keep the flag set internally consistent so eligibility gates cannot be
    // bypassed by contradictory data entry.
    if (product.installationType === "WALL_MOUNTED" && !product.isWallMounted) {
      ctx.addIssue({
        code: "custom",
        path: ["isWallMounted"],
        message: "WALL_MOUNTED installation requires isWallMounted=true",
      });
    }
    if (
      product.installationType === "ADHESIVE_MOUNTED" &&
      !product.requiresAdhesive
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["requiresAdhesive"],
        message: "ADHESIVE_MOUNTED installation requires requiresAdhesive=true",
      });
    }
  });

export type ProductInput = z.infer<typeof productInputSchema>;
