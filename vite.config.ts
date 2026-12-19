/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { readFileSync } from "node:fs";

// Tauri expects a fixed port and must see Rust compiler errors in the terminal.
const host = process.env.TAURI_DEV_HOST;

// Unreleased features (src/app/features.ts) can only be reached in builds made
// with CREATORDOC_DEV_FEATURES=1. Installers are built without it, so their
// code paths are compiled out (ADR 0004).
const devFeatures = process.env.CREATORDOC_DEV_FEATURES === "1";
const appVersion = (JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string }).version;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { __DEV_FEATURES__: JSON.stringify(devFeatures), __APP_VERSION__: JSON.stringify(appVersion) },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  build: {
    // Tauri on Windows uses WebView2 (Chromium).
    target: "chrome111",
    minify: !process.env.TAURI_ENV_DEBUG ? "oxc" : false,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },
  test: {
    environment: "node",
    // A zone with a real UTC offset, so date bugs that UTC would hide show up.
    env: { TZ: "America/Sao_Paulo" },
    include: ["src/**/*.test.ts", "tools/**/*.test.mjs"],
  },
});
