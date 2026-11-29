import { describe, expect, it } from "vitest";
import { isShareLinkErrorCode, toRotateOutcome } from "./share-link";

describe("toRotateOutcome", () => {
  it("maps the RPC statuses", () => {
    expect(toRotateOutcome({ status: "rotated" }, null)).toEqual({ kind: "rotated" });
    expect(toRotateOutcome({ status: "not_found" }, null)).toEqual({ kind: "not-found" });
  });

  it("treats an error, a malformed payload or an unknown status as a failure", () => {
    expect(toRotateOutcome({ status: "rotated" }, { code: "42501" })).toEqual({ kind: "error" });
    expect(toRotateOutcome(null, null)).toEqual({ kind: "error" });
    expect(toRotateOutcome(["rotated"], null)).toEqual({ kind: "error" });
    expect(toRotateOutcome({ status: "maybe" }, null)).toEqual({ kind: "error" });
  });
});

describe("isShareLinkErrorCode", () => {
  it("only accepts known codes", () => {
    expect(isShareLinkErrorCode("link-reset-failed")).toBe(true);
    expect(isShareLinkErrorCode("toString")).toBe(false);
    expect(isShareLinkErrorCode(null)).toBe(false);
  });
});
