import type { RetentionPoint } from "./curve";
import type { PlatformMetrics } from "./diagnose";
import { readImage } from "./extract";
import { ocrText } from "./ocr";
import { findCurve, readMetricsText } from "./screenshot";

/** What one or more screenshots gave, ready to save. */
export interface PrintReading {
  points: RetentionPoint[];
  metrics: PlatformMetrics;
  /** Labels of the numbers that were read, in the order found. */
  found: string[];
  /** The screenshot the curve came from, to fix it with taps. */
  curveFile: File | null;
  /** Screenshots where neither a curve nor a number was found. */
  unread: string[];
}

/**
 * Reads the platform's screenshots on the device: the retention curve
 * (findCurve) and the numbers (OCR + readMetricsText). Several screenshots
 * can be given at once; the first value found for each number wins.
 */
export async function readPrints(files: File[], videoDuration: number | null, onStep?: (text: string) => void): Promise<PrintReading> {
  const out: PrintReading = { points: [], metrics: {}, found: [], curveFile: null, unread: [] };
  for (const [i, file] of files.entries()) {
    onStep?.(files.length > 1 ? `Lendo o print ${i + 1} de ${files.length}…` : "Lendo o print…");
    const { raster, url } = await readImage(file);
    URL.revokeObjectURL(url);
    let text = "";
    try {
      text = await ocrText(file);
    } catch {
      // Without the text reader the curve can still be read.
    }
    const read = readMetricsText(text);
    const duration = videoDuration ?? read.chartEnd;
    const curve = !out.points.length && duration ? findCurve(raster, duration) : null;
    if (curve) {
      out.points = curve.points;
      out.curveFile = file;
    }
    let any = !!curve;
    for (const [k, v] of Object.entries(read.metrics) as [keyof PlatformMetrics, PlatformMetrics[keyof PlatformMetrics]][]) {
      if (k === "sources") {
        const src = { ...(v as NonNullable<PlatformMetrics["sources"]>), ...out.metrics.sources };
        out.metrics.sources = src;
        any = true;
      } else if (out.metrics[k] == null) {
        (out.metrics as Record<string, unknown>)[k] = v;
        any = true;
      }
    }
    for (const f of read.found) if (!out.found.includes(f)) out.found.push(f);
    if (!any) out.unread.push(file.name);
  }
  return out;
}
