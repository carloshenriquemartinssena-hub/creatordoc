import { describe, expect, it } from "vitest";
import { isNewer } from "./updates";

describe("update versions", () => {
  it("compares numbers, not text", () => {
    expect(isNewer("0.7.0", "0.6.0")).toBe(true);
    expect(isNewer("0.10.0", "0.9.2")).toBe(true);
    expect(isNewer("v1.0.0", "0.12.3")).toBe(true);
    expect(isNewer("0.6.0", "0.6.0")).toBe(false);
    expect(isNewer("0.5.9", "0.6.0")).toBe(false);
  });
});
