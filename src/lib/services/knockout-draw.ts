/**
 * Codes the knockout-draw endpoint puts in the league page URL. The page maps a code to fixed text, so a crafted
 * link can never make it show arbitrary text.
 */
export const KNOCKOUT_ERROR_MESSAGES = {
  "groups-unfinished": "Every group match needs a score before the knockout can be drawn.",
  "knockout-already-drawn": "The knockout has already been drawn.",
  "knockout-failed": "The knockout could not be drawn. Try again.",
} as const;

export type KnockoutErrorCode = keyof typeof KNOCKOUT_ERROR_MESSAGES;

export function isKnockoutErrorCode(value: string | null | undefined): value is KnockoutErrorCode {
  return value !== null && value !== undefined && Object.hasOwn(KNOCKOUT_ERROR_MESSAGES, value);
}

export const KNOCKOUT_DRAWN_NOTICE = "knockout-drawn";
export const KNOCKOUT_DRAWN_MESSAGE = "Knockout drawn. Players can now enter its scores through the share link.";

export type SeedOutcome = { kind: "seeded" } | { kind: "not-found" } | { kind: "error"; code: KnockoutErrorCode };

/** Reads a seed_knockout payload without trusting its shape. */
export function toSeedOutcome(data: unknown, error: unknown): SeedOutcome {
  if (error || typeof data !== "object" || data === null || Array.isArray(data)) {
    return { kind: "error", code: "knockout-failed" };
  }
  switch ((data as Record<string, unknown>).status) {
    case "seeded":
      return { kind: "seeded" };
    case "not_found":
      return { kind: "not-found" };
    case "groups_unfinished":
      return { kind: "error", code: "groups-unfinished" };
    case "already_seeded":
      return { kind: "error", code: "knockout-already-drawn" };
    default:
      return { kind: "error", code: "knockout-failed" };
  }
}
