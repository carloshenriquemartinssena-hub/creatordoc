/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { createReadStream, readFileSync } from "node:fs";
import type { Plugin } from "vite";

// Tauri expects a fixed port and must see Rust compiler errors in the terminal.
const host = process.env.TAURI_DEV_HOST;

// Unreleased features (src/app/features.ts) can only be reached in builds made
// with CREATORDOC_DEV_FEATURES=1. Installers are built without it, so their
// code paths are compiled out (ADR 0004).
const devFeatures = process.env.CREATORDOC_DEV_FEATURES === "1";
const appVersion = (JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string }).version;

/**
 * The Desflopa reads screenshots with Tesseract on the device (docs/adr/0021):
 * its worker, engine and language data are served from the app itself, never
 * from a CDN. Two engine builds: with SIMD (most devices) and without.
 */
const OCR_FILES: Record<string, string> = {
  "ocr/worker.min.js": "node_modules/tesseract.js/dist/worker.min.js",
  "ocr/core-simd-lstm.wasm.js": "node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
  "ocr/core-lstm.wasm.js": "node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js",
  "ocr/por.traineddata.gz": "node_modules/@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz",
  "ocr/eng.traineddata.gz": "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
};

function ocrAssets(): Plugin {
  return {
    name: "imunixx-ocr-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = OCR_FILES[(req.url ?? "").slice(1).split("?")[0]!];
        if (!file) return next();
        res.setHeader("Content-Type", file.endsWith(".gz") ? "application/octet-stream" : "text/javascript");
        createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const [fileName, file] of Object.entries(OCR_FILES)) this.emitFile({ type: "asset", fileName, source: readFileSync(file) });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), ocrAssets()],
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
