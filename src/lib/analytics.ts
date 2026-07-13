// Analytics abstraction. Events carry a fixed name and a flat, allowlisted
// property bag — never PII, private images, signed URLs, or tokens. The
// default sink logs locally; a production sink (PostHog, Plausible, etc.)
// plugs in behind trackEvent without touching call sites.

import { log } from "@/lib/log";

export type AnalyticsEventName =
  | "project.created"
  | "project.submitted"
  | "generation.completed"
  | "plan.approved"
  | "plan.swapped"
  | "share.created"
  | "share.revoked"
  | "share.viewed"
  | "merchant.click"
  | "feedback.submitted"
  | "project.deleted"
  | "account.deleted";

// Only these property keys are ever emitted. Everything else is dropped —
// an accidental `email` or `signedUrl` property can't leak by construction.
const ALLOWED_PROPS = new Set([
  "projectId",
  "planId",
  "productId",
  "tier",
  "status",
  "totalCents",
  "rating",
  "count",
]);

export function trackEvent(
  name: AnalyticsEventName,
  props: Record<string, string | number | boolean> = {},
): void {
  const safe: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(props)) {
    if (ALLOWED_PROPS.has(key)) safe[key] = value;
  }
  // Local sink. Swap for a real provider here when one is configured.
  log.info(`analytics.${name}`, safe);
}
