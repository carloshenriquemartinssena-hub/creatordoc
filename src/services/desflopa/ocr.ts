import { createWorker, OEM, type Worker } from "tesseract.js";

/**
 * Reads the text of a screenshot on the device with Tesseract (Portuguese and
 * English). The engine and the language data ship with the app
 * (vite.config.ts → OCR_FILES); nothing is downloaded and nothing leaves the
 * device. The worker is kept for a minute after use, then closed.
 */

/** WebAssembly SIMD support (the same probe wasm-feature-detect uses). */
function simd(): boolean {
  try {
    return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  } catch {
    return false;
  }
}

let worker: Promise<Worker> | null = null;
let idle: ReturnType<typeof setTimeout> | null = null;

function getWorker(): Promise<Worker> {
  worker ??= createWorker(["por", "eng"], OEM.LSTM_ONLY, {
    workerPath: "/ocr/worker.min.js",
    corePath: simd() ? "/ocr/core-simd-lstm.wasm.js" : "/ocr/core-lstm.wasm.js",
    langPath: "/ocr",
    gzip: true,
    workerBlobURL: false,
    cacheMethod: "none",
  }).catch((e: unknown) => {
    worker = null;
    throw e;
  });
  return worker;
}

/** The text of an image (a screenshot), line by line. */
export async function ocrText(image: HTMLCanvasElement | Blob): Promise<string> {
  if (idle) clearTimeout(idle);
  const w = await getWorker();
  try {
    const r = await w.recognize(image);
    return r.data.text;
  } finally {
    idle = setTimeout(() => {
      const current = worker;
      worker = null;
      void current?.then((x) => x.terminate());
    }, 60_000);
  }
}
