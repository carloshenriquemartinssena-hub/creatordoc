import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolveTheme } from "./theme";

describe("theme", () => {
  it("resolves the choice, following the system only when asked", () => {
    expect(resolveTheme("dark", true)).toBe("dark");
    expect(resolveTheme("light", false)).toBe("light");
    expect(resolveTheme("system", true)).toBe("light");
    expect(resolveTheme("system", false)).toBe("dark");
  });

  it("gives the light theme a value for every color the dark theme defines", () => {
    const css = readFileSync("src/styles/globals.css", "utf8");
    const block = (start: string) => {
      const i = css.indexOf(start);
      return css.slice(i, css.indexOf("}", i));
    };
    const names = (text: string) => new Set([...text.matchAll(/(--color-[a-z0-9-]+):/g)].map((m) => m[1]!));
    const dark = names(block("@theme {"));
    const light = names(block(':root[data-theme="light"] {\n  --color-canvas'));
    // Platform colors read on both backgrounds; everything else needs a light value.
    const shared = new Set(["--color-yt", "--color-tt", "--color-ig"]);
    const missing = [...dark].filter((n) => !shared.has(n) && !light.has(n));
    expect(missing).toEqual([]);
  });
});
