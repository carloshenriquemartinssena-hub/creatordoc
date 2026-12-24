import { clock, round } from "./measure";

/**
 * Desflopa: the retention curve. It comes from a screenshot the creator reads
 * with the tracer below, or from points typed by hand ("caiu forte em 0:04").
 * The text form is the source of truth: the tracer only fills it in.
 */

export interface RetentionPoint {
  /** Seconds from the start. */
  t: number;
  /** Share of the audience still watching, 0–100 (can pass 100 with replays). */
  pct: number;
}

export interface Drop {
  from: number;
  to: number;
  /** Percentage points lost in the stretch. */
  loss: number;
  startPct: number;
  endPct: number;
}

/** Seconds from "0:04", "1:02", "4", "4s", "4,5". */
export function parseTime(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/\s*(segundos|seg|s)$/, "").replace(",", ".").trim();
  const m = /^(\d+):(\d{1,2}(?:\.\d+)?)$/.exec(t);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  if (/^\d+(?:\.\d+)?$/.test(t)) return Number(t);
  return null;
}

/**
 * One point per line: a time and a percentage, in any order of separators.
 * "0:04 62%", "0:04 - 62", "4s: 62%". Lines that do not parse are ignored
 * and reported, so the screen can say which.
 */
export function parseRetention(text: string): { points: RetentionPoint[]; bad: string[] } {
  const points: RetentionPoint[] = [];
  const bad: string[] = [];
  for (const raw of text.split(/\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^(\d+(?::\d{1,2})?(?:[.,]\d+)?)\s*s?\s*[-–:=→>\s]\s*(\d+(?:[.,]\d+)?)\s*%?$/i.exec(line);
    const t = m?.[1] ? parseTime(m[1]) : null;
    const pct = m?.[2] ? Number(m[2].replace(",", ".")) : NaN;
    if (t === null || !Number.isFinite(pct) || pct < 0 || pct > 300) {
      bad.push(line);
      continue;
    }
    points.push({ t, pct });
  }
  return { points: normalize(points), bad };
}

/** "0:04", or "0:02,3" when the point is between whole seconds. */
function pointTime(t: number): string {
  const s = round(t, 1);
  if (Number.isInteger(s)) return clock(s);
  const m = Math.floor(s / 60);
  const r = round(s - m * 60, 1);
  return `${m}:${r < 10 ? "0" : ""}${r.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}`;
}

export function formatRetention(points: RetentionPoint[]): string {
  return points.map((p) => `${pointTime(p.t)} ${round(p.pct, 1).toLocaleString("pt-BR")}%`).join("\n");
}

/** Sorted, one point per time, clamped. Every curve starts at 100% at 0:00 (everyone who opened it was there). */
export function normalize(points: RetentionPoint[], duration?: number): RetentionPoint[] {
  const byT = new Map<number, number>();
  for (const p of points) {
    if (!Number.isFinite(p.t) || !Number.isFinite(p.pct)) continue;
    const t = round(Math.max(0, duration ? Math.min(duration, p.t) : p.t), 2);
    byT.set(t, round(Math.max(0, Math.min(300, p.pct)), 1));
  }
  const out = [...byT.entries()].sort((a, b) => a[0] - b[0]).map(([t, pct]) => ({ t, pct }));
  if (out[0] && out[0].t > 0) out.unshift({ t: 0, pct: 100 });
  return out;
}

/** Linear reading of the curve at `t` (null outside it). */
export function retentionAt(points: RetentionPoint[], t: number): number | null {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last || t < first.t || t > last.t) return null;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (t <= b.t) return b.t === a.t ? b.pct : a.pct + ((b.pct - a.pct) * (t - a.t)) / (b.t - a.t);
  }
  return last.pct;
}

/** Below this, a stretch is not a drop worth pointing at. */
export const MIN_DROP = 8;
/** A drop has to fall this many times faster than the curve does on average. */
export const DROP_SPEED = 2;

/**
 * Stretches where people left much faster than usual. The curve is read
 * every 0.5 s; a window of up to 3 s that loses at least MIN_DROP points and
 * DROP_SPEED times the average pace is a drop. Overlapping windows merge.
 * The largest drops come first.
 */
export function findDrops(points: RetentionPoint[]): Drop[] {
  if (points.length < 2) return [];
  const end = points[points.length - 1]!.t;
  const start = points[0]!.t;
  if (end - start <= 0) return [];
  const avgPace = Math.max(0.5, (points[0]!.pct - points[points.length - 1]!.pct) / (end - start));
  const step = 0.5;
  const marks: number[] = [];
  for (let t = start; t <= end + 1e-9; t += step) marks.push(round(t, 2));
  const raw: Drop[] = [];
  for (let i = 0; i < marks.length; i++) {
    let best: Drop | null = null;
    const mi = marks[i]!;
    for (let j = i + 1; j < marks.length && marks[j]! - mi <= 3 + 1e-9; j++) {
      const mj = marks[j]!;
      const a = retentionAt(points, mi)!;
      const b = retentionAt(points, mj)!;
      const loss = a - b;
      const span = mj - mi;
      if (loss >= MIN_DROP && loss / span >= DROP_SPEED * avgPace && (!best || loss / span > best.loss / (best.to - best.from))) {
        best = { from: mi, to: mj, loss, startPct: a, endPct: b };
      }
    }
    if (best) raw.push(best);
  }
  // Merge overlapping windows into one stretch.
  const merged: Drop[] = [];
  for (const d of raw.sort((a, b) => a.from - b.from)) {
    const last = merged[merged.length - 1];
    if (last && d.from <= last.to) {
      last.to = Math.max(last.to, d.to);
    } else merged.push({ ...d });
  }
  return merged
    .map((d) => {
      // Trim flat ends so the stretch shows where the fall really is.
      let { from, to } = d;
      const flat = Math.max(0.5, 0.35 * ((retentionAt(points, from)! - retentionAt(points, to)!) / (to - from)) * step);
      while (to - from > step && retentionAt(points, from)! - retentionAt(points, from + step)! < flat) from = round(from + step, 2);
      while (to - from > step && retentionAt(points, to - step)! - retentionAt(points, to)! < flat) to = round(to - step, 2);
      const startPct = retentionAt(points, from)!;
      const endPct = retentionAt(points, to)!;
      return { from, to, startPct: round(startPct, 1), endPct: round(endPct, 1), loss: round(startPct - endPct, 1) };
    })
    .filter((d) => d.loss >= MIN_DROP)
    .sort((a, b) => b.loss - a.loss);
}

// ─── Reading the curve from a screenshot ────────────────────────────────────

export interface Raster {
  width: number;
  height: number;
  /** RGBA, 4 bytes per pixel. */
  data: Uint8ClampedArray;
}

/** The chart area: (left, top) is 0:00 at `top` %, (right, bottom) is the end at `bottom` %. */
export interface ChartBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type Rgb = readonly [number, number, number];

export function colorAt(img: Raster, x: number, y: number): Rgb {
  let r = 0,
    g = 0,
    b = 0,
    n = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const px = Math.min(img.width - 1, Math.max(0, Math.round(x) + dx));
      const py = Math.min(img.height - 1, Math.max(0, Math.round(y) + dy));
      const i = (py * img.width + px) * 4;
      r += img.data[i]!;
      g += img.data[i + 1]!;
      b += img.data[i + 2]!;
      n += 1;
    }
  }
  return [r / n, g / n, b / n];
}

const saturation = ([r, g, b]: Rgb) => {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
};

/** The most common strongly coloured pixel in the box: usually the curve. */
export function dominantColor(img: Raster, box: ChartBox): Rgb | null {
  const bins = new Map<string, { n: number; sum: [number, number, number] }>();
  for (let y = Math.max(0, Math.floor(box.top)); y < Math.min(img.height, box.bottom); y += 1) {
    for (let x = Math.max(0, Math.floor(box.left)); x < Math.min(img.width, box.right); x += 1) {
      const i = (y * img.width + x) * 4;
      const c: Rgb = [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!];
      if (saturation(c) < 0.35 || Math.max(...c) < 70) continue;
      const key = c.map((v) => v >> 5).join(",");
      const bin = bins.get(key) ?? { n: 0, sum: [0, 0, 0] };
      bin.n += 1;
      bin.sum[0] += c[0];
      bin.sum[1] += c[1];
      bin.sum[2] += c[2];
      bins.set(key, bin);
    }
  }
  let best: { n: number; sum: [number, number, number] } | null = null;
  for (const b of bins.values()) if (!best || b.n > best.n) best = b;
  return best && best.n >= 10 ? [best.sum[0] / best.n, best.sum[1] / best.n, best.sum[2] / best.n] : null;
}

/**
 * Follows the line of colour `color` across the box. In each column it takes
 * the top edge of the matching pixels (charts often shade the area under the
 * line in a lighter tone, which the tolerance leaves out). Returns up to
 * `samples` points; columns without the colour are skipped, never guessed.
 */
export function traceCurve(
  img: Raster,
  box: ChartBox,
  color: Rgb,
  scale: { duration: number; topPct?: number; bottomPct?: number },
  samples = 40,
  tolerance = 70,
): RetentionPoint[] {
  const topPct = scale.topPct ?? 100;
  const bottomPct = scale.bottomPct ?? 0;
  const w = box.right - box.left;
  const h = box.bottom - box.top;
  if (w < 4 || h < 4) return [];
  const out: RetentionPoint[] = [];
  const near = (i: number) =>
    Math.abs(img.data[i]! - color[0]) + Math.abs(img.data[i + 1]! - color[1]) + Math.abs(img.data[i + 2]! - color[2]) <= tolerance;
  for (let k = 0; k < samples; k++) {
    const x = Math.round(box.left + (w * k) / (samples - 1));
    if (x < 0 || x >= img.width) continue;
    let y0: number | null = null;
    let y1: number | null = null;
    for (let y = Math.max(0, Math.floor(box.top)); y <= Math.min(img.height - 1, Math.ceil(box.bottom)); y++) {
      if (near((y * img.width + x) * 4)) {
        if (y0 === null) y0 = y;
        y1 = y;
      } else if (y0 !== null) break;
    }
    if (y0 === null || y1 === null) continue;
    const y = (y0 + y1) / 2;
    const frac = (y - box.top) / h;
    out.push({ t: round(((x - box.left) / w) * scale.duration, 2), pct: round(topPct + (bottomPct - topPct) * frac, 1) });
  }
  return out;
}
