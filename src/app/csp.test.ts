import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The app's Content Security Policy (src-tauri/tauri.conf.json). The Desflopa
 * reads the chosen video and screenshot from memory (blob: URLs); without
 * these sources the installed app refuses every file, while the browser
 * preview (no CSP) still works. That happened in 0.14.0.
 */
const conf = JSON.parse(readFileSync(new URL("../../src-tauri/tauri.conf.json", import.meta.url), "utf8")) as { app: { security: { csp: string } } };
const directives = new Map(
  conf.app.security.csp
    .split(";")
    .map((d) => d.trim().split(/\s+/))
    .filter((d) => d[0])
    .map((d) => [d[0]!, d.slice(1)] as const),
);

describe("content security policy", () => {
  it("lets the app play and read videos chosen on the device", () => {
    expect(directives.get("media-src")).toContain("blob:");
  });
  it("lets the app show screenshots and preview frames", () => {
    expect(directives.get("img-src")).toEqual(expect.arrayContaining(["blob:", "data:"]));
  });
  it("lets the screenshot reader load its engine and language files from the app itself", () => {
    expect(directives.get("connect-src")).toContain("'self'");
    expect(directives.get("script-src")).toContain("'wasm-unsafe-eval'");
  });
  it("keeps everything else locked to the app itself", () => {
    expect(directives.get("default-src")).toEqual(["'self'"]);
  });
});
