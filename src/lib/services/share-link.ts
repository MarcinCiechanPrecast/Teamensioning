/**
 * Codes the share-link reset endpoint puts in the league page URL. The page maps a code to fixed text, so a crafted
 * link can never make it show arbitrary text.
 */
export const SHARE_LINK_ERROR_MESSAGES = {
  "link-reset-failed": "The share link could not be reset. Try again.",
} as const;

export type ShareLinkErrorCode = keyof typeof SHARE_LINK_ERROR_MESSAGES;

export function isShareLinkErrorCode(value: string | null | undefined): value is ShareLinkErrorCode {
  return value !== null && value !== undefined && Object.hasOwn(SHARE_LINK_ERROR_MESSAGES, value);
}

export const LINK_RESET_NOTICE = "link-reset";
export const LINK_RESET_MESSAGE = "Share link reset. The old link no longer works — send players the new one.";

export type RotateOutcome = { kind: "rotated" } | { kind: "not-found" } | { kind: "error" };

/** Reads a rotate_share_token payload without trusting its shape. */
export function toRotateOutcome(data: unknown, error: unknown): RotateOutcome {
  if (error) return { kind: "error" };
  if (typeof data !== "object" || data === null || Array.isArray(data)) return { kind: "error" };
  const status = (data as Record<string, unknown>).status;
  if (status === "rotated") return { kind: "rotated" };
  if (status === "not_found") return { kind: "not-found" };
  return { kind: "error" };
}
