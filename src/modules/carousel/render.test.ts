import { describe, expect, it } from "vitest";
import { fit, wrap } from "./render";

// Every character is half the font size wide.
function fakeCtx() {
  const ctx = {
    font: "400 10px x",
    measureText(t: string) {
      const size = Number(/(\d+)px/.exec(ctx.font)![1]);
      return { width: t.length * size * 0.5 } as TextMetrics;
    },
  };
  return ctx;
}

describe("slide text layout", () => {
  it("wraps by words, keeps the person's line breaks and cuts words too wide for the box", () => {
    const ctx = fakeCtx();
    expect(wrap(ctx, "um dois três quatro", 50)).toEqual(["um dois", "três", "quatro"]);
    expect(wrap(ctx, "linha um\n\nlinha dois", 100)).toEqual(["linha um", "", "linha dois"]);
    expect(wrap(ctx, "abcdefghijkl", 30)).toEqual(["abcdef", "ghijkl"]);
  });

  it("shrinks the text until it fits, never below the minimum", () => {
    const ctx = fakeCtx();
    const head = { text: "Título curto", max: 100, min: 20, weight: 700, lineHeight: 1 };
    const roomy = fit(ctx, "x", [head], 1000, 1000, 0);
    expect(roomy.sizes).toEqual([100]);
    const tight = fit(ctx, "x", [head], 300, 60, 0);
    expect(tight.sizes[0]).toBeLessThan(100);
    expect(tight.height).toBeLessThanOrEqual(60);
    const impossible = fit(ctx, "x", [{ ...head, text: "palavra ".repeat(200) }], 100, 10, 0);
    expect(impossible.sizes).toEqual([20]);
  });
});
