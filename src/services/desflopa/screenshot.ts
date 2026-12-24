import { fold } from "../db/fold";
import { normalize, parseTime, traceCurve, type ChartBox, type Raster, type RetentionPoint, type Rgb } from "./curve";
import type { PlatformMetrics } from "./diagnose";

/**
 * Desflopa: reads a screenshot of the platform's numbers with no taps
 * (docs/DESFLOPA-METODOLOGIA.md §3). Two independent readings:
 * - `findCurve` finds the retention line by itself: the coloured line that
 *   crosses the chart as a thin run, column after column; its first point is
 *   100% (every retention curve starts there) and the chart's floor is 0%;
 * - `readMetricsText` takes the text the OCR read and picks the numbers next
 *   to the labels each platform uses ("Tempo médio assistido", "Visualizações"…).
 * Both only read pixels and text on the device. Anything they are not sure of
 * is left out, never guessed: the screen then asks for the three taps.
 */

// ─── The curve ──────────────────────────────────────────────────────────────

const sat = (r: number, g: number, b: number) => {
  const max = Math.max(r, g, b);
  return max === 0 ? 0 : (max - Math.min(r, g, b)) / max;
};

const dist = (data: Uint8ClampedArray, i: number, c: Rgb) => Math.abs(data[i]! - c[0]) + Math.abs(data[i + 1]! - c[1]) + Math.abs(data[i + 2]! - c[2]);

/** The strongly coloured tones of the image, most common first. */
function candidateColors(img: Raster, step: number): Rgb[] {
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let y = 0; y < img.height; y += step) {
    for (let x = 0; x < img.width; x += step) {
      const i = (y * img.width + x) * 4;
      const r = img.data[i]!,
        g = img.data[i + 1]!,
        b = img.data[i + 2]!;
      if (sat(r, g, b) < 0.4 || Math.max(r, g, b) < 80) continue;
      const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
      const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      bin.n++;
      bin.r += r;
      bin.g += g;
      bin.b += b;
      bins.set(key, bin);
    }
  }
  return [...bins.values()]
    .filter((b) => b.n >= 4)
    .sort((a, b) => b.n - a.n)
    .slice(0, 8)
    .map((b) => [b.r / b.n, b.g / b.n, b.b / b.n] as const);
}

interface Run {
  x0: number;
  x1: number;
  /** Top edge of the line in each column, from x0 to x1. */
  ys: number[];
}

/** The longest stretch of columns where `color` appears as a thin line (not a block of text or a button). */
function longestLine(img: Raster, color: Rgb, tol: number): Run | null {
  const maxThick = Math.max(6, Math.round(img.height * 0.03));
  let best: Run | null = null;
  let cur: Run | null = null;
  let gap = 0;
  const close = (r: Run | null) => {
    if (r && (!best || r.x1 - r.x0 > best.x1 - best.x0)) best = r;
  };
  for (let x = 0; x < img.width; x++) {
    // The first run of the colour from the top of this column.
    let y0 = -1;
    let y1 = -1;
    for (let y = 0; y < img.height; y++) {
      if (dist(img.data, (y * img.width + x) * 4, color) <= tol) {
        if (y0 < 0) y0 = y;
        y1 = y;
      } else if (y0 >= 0) break;
    }
    const thin = y0 >= 0 && y1 - y0 + 1 <= maxThick;
    const prevY = cur ? cur.ys[cur.ys.length - 1]! : null;
    const continues = thin && cur && prevY !== null && Math.abs(y0 - prevY) <= Math.max(8, img.height * 0.04) + gap * 2;
    if (continues && cur) {
      // Fill the skipped columns with the last height, so ys stays one per column.
      for (let k = 0; k < gap; k++) cur.ys.push(prevY!);
      cur.ys.push(y0);
      cur.x1 = x;
      gap = 0;
    } else if (thin) {
      close(cur);
      cur = { x0: x, x1: x, ys: [y0] };
      gap = 0;
    } else if (cur) {
      gap++;
      if (gap > Math.max(3, img.width * 0.01)) {
        close(cur);
        cur = null;
        gap = 0;
      }
    }
  }
  close(cur);
  return best;
}

/** Background tone: the most common colour of the image. */
function background(img: Raster): Rgb {
  const bins = new Map<number, number>();
  let top = 0;
  let topKey = 0;
  for (let i = 0; i < img.data.length; i += 4 * 7) {
    const key = ((img.data[i]! >> 4) << 8) | ((img.data[i + 1]! >> 4) << 4) | (img.data[i + 2]! >> 4);
    const n = (bins.get(key) ?? 0) + 1;
    bins.set(key, n);
    if (n > top) {
      top = n;
      topKey = key;
    }
  }
  return [((topKey >> 8) & 15) * 16 + 8, ((topKey >> 4) & 15) * 16 + 8, (topKey & 15) * 16 + 8];
}

/** Rows that are a horizontal rule (axis or grid line) across x0..x1, grouped. */
function horizontalRules(img: Raster, x0: number, x1: number, curve: Rgb, bg: Rgb): number[] {
  const rows: number[] = [];
  const span = x1 - x0 + 1;
  for (let y = 0; y < img.height; y++) {
    let hit = 0;
    for (let x = x0; x <= x1; x++) {
      const i = (y * img.width + x) * 4;
      if (dist(img.data, i, bg) > 30 && dist(img.data, i, curve) > 90 && sat(img.data[i]!, img.data[i + 1]!, img.data[i + 2]!) < 0.3) hit++;
    }
    if (hit / span >= 0.45) rows.push(y);
  }
  const groups: number[] = [];
  for (let k = 0; k < rows.length; k++) {
    if (k > 0 && rows[k]! - rows[k - 1]! <= 2) continue;
    let end = k;
    while (end + 1 < rows.length && rows[end + 1]! - rows[end]! <= 2) end++;
    // A thick band is a block (a bar, a card), not a rule.
    if (rows[end]! - rows[k]! <= 4) groups.push((rows[k]! + rows[end]!) / 2);
  }
  return groups;
}

/** How far down the tinted area under the line goes, in most columns: the chart's floor. */
function fillFloor(img: Raster, run: Run, curve: Rgb, bg: Rgb): number | null {
  const floors: number[] = [];
  const cols = Math.min(24, run.x1 - run.x0);
  for (let k = 1; k < cols; k++) {
    const x = Math.round(run.x0 + ((run.x1 - run.x0) * k) / cols);
    const yLine = run.ys[x - run.x0]!;
    let y = yLine + 6;
    let tinted = 0;
    for (; y < img.height; y++) {
      const i = (y * img.width + x) * 4;
      const offBg = dist(img.data, i, bg) > 18;
      // The fill is a lighter or darker tone of the line's colour, not grey.
      const sameHue = sat(img.data[i]!, img.data[i + 1]!, img.data[i + 2]!) > 0.12 && dist(img.data, i, curve) < 400;
      if (offBg && sameHue) tinted++;
      else break;
    }
    if (tinted > 6) floors.push(y);
  }
  if (floors.length < cols * 0.6) return null;
  floors.sort((a, b) => a - b);
  return floors[Math.floor(floors.length / 2)]!;
}

export interface FoundCurve {
  box: ChartBox;
  color: Rgb;
  points: RetentionPoint[];
}

/**
 * Finds the retention curve in a screenshot. Returns null when no line
 * crosses enough of the image or the chart's floor cannot be told apart:
 * then the person taps the corners.
 */
export function findCurve(img: Raster, duration: number): FoundCurve | null {
  if (img.width < 40 || img.height < 40 || duration <= 0) return null;
  const step = Math.max(1, Math.round(Math.max(img.width, img.height) / 500));
  const bg = background(img);
  let best: { run: Run; color: Rgb } | null = null;
  for (const color of candidateColors(img, step)) {
    const run = longestLine(img, color, 60);
    if (!run) continue;
    if (!best || run.x1 - run.x0 > best.run.x1 - best.run.x0) best = { run, color };
  }
  if (!best || best.run.x1 - best.run.x0 < img.width * 0.3) return null;
  const { run, color } = best;
  const start = run.ys[0]!;
  const low = Math.max(...run.ys);
  // The floor: the lowest rule of the evenly spaced grid that starts below the line,
  // or, without rules, where the tinted area under the line ends.
  const rules = horizontalRules(img, run.x0, run.x1, color, bg).filter((y) => y > low - 2);
  let floor: number | null = null;
  if (rules.length) {
    floor = rules[0]!;
    if (rules.length >= 2) {
      const gapRef = rules[1]! - rules[0]!;
      for (let k = 1; k < rules.length; k++) {
        const gap = rules[k]! - rules[k - 1]!;
        if (Math.abs(gap - gapRef) <= Math.max(3, gapRef * 0.15)) floor = rules[k]!;
        else break;
      }
    }
    // A rule far below everything (a divider under the chart) is not the floor.
    if (floor - start > (low - start) * 8 + img.height * 0.15) floor = null;
  }
  floor ??= fillFloor(img, run, color, bg);
  if (floor === null || floor - start < 12) return null;
  // traceCurve reads the middle of the line, so 100% is the middle of its first column.
  let thick = 0;
  while (start + thick < img.height && dist(img.data, ((start + thick) * img.width + run.x0) * 4, color) <= 60) thick++;
  const box: ChartBox = { left: run.x0, top: start + Math.max(0, thick - 1) / 2, right: run.x1, bottom: floor };
  const samples = Math.max(8, Math.min(40, Math.round(duration * 2) + 1));
  const points = normalize(traceCurve(img, box, color, { duration }, samples), duration);
  if (points.length < 3) return null;
  // The first column is 100% by construction; rounding at the line's edge must not move it.
  if (points[0]!.t === 0) points[0] = { t: 0, pct: 100 };
  return { box, color, points };
}

// ─── The numbers ────────────────────────────────────────────────────────────

type MetricKey = Exclude<keyof PlatformMetrics, "sources">;
type SourceKey = keyof NonNullable<PlatformMetrics["sources"]>;

/** Labels as each platform writes them (pt-BR and English), folded (no accents, lower case). */
const LABELS: [MetricKey | `src.${SourceKey}`, RegExp][] = [
  ["avgWatchSeconds", /(tempo medio|duracao media|average (watch|view)|avg\.? watch)/],
  ["completionPct", /(video completo|assistiram ate o fim|watched (the )?full|full video)/],
  ["views", /(visualiza|reproduc|views?\b|plays?\b)/],
  ["likes", /(curtida|gostei|likes?\b)/],
  ["comments", /(comentario|comments?\b)/],
  ["shares", /(compartilhamento|envios|shares?\b)/],
  ["saves", /(salvo|salvament|favorito|saves?\b)/],
  ["src.fyp", /(para voce|for you|explorar|reels? tab)/],
  ["src.profile", /(perfil|profile)/],
  ["src.following", /(seguindo|following|seguidores|followers)/],
  ["src.search", /(pesquisa|busca|search)/],
];

/** Labels that look like a metric but are another one ("Tempo total de reprodução" is not views). */
const NOT_A_METRIC = /(tempo total|total (play|watch)|novos seguidores|new followers|taxa de retencao|retention|alcance|reach|contas)/;

/** "12,4 mil" → 12400, "1,2 mi" → 1200000, "12.345" → 12345, "1.2K" → 1200, "8,42%" → 8.42. */
export function readCount(text: string): number | null {
  const t = text.toLowerCase().replace(/\s+/g, " ").trim();
  const m = /(\d[\d.,]*)\s*(mil|mi|milh[oõ]es|bi|k|m|b)?\b/.exec(t);
  if (!m) return null;
  let num = m[1]!;
  const unit = m[2];
  if (unit) {
    num = num.replace(",", ".");
  } else if (/^\d{1,3}([.,]\d{3})+$/.test(num)) {
    num = num.replace(/[.,]/g, "");
  } else {
    num = num.replace(",", ".");
  }
  let v = Number(num);
  if (!Number.isFinite(v)) return null;
  if (unit === "mil" || unit === "k") v *= 1e3;
  else if (unit === "mi" || unit?.startsWith("milh") || unit === "m") v *= 1e6;
  else if (unit === "bi" || unit === "b") v *= 1e9;
  return Math.round(v * 100) / 100;
}

/** "6,1s" → 6.1, "0:24" → 24, "1min 5s" → 65, "1m 05s" → 65. */
export function readDuration(text: string): number | null {
  const t = text.toLowerCase().trim();
  const ms = /(\d+)\s*(?:min|m)\s*(\d+(?:[.,]\d+)?)\s*s/.exec(t);
  if (ms) return Number(ms[1]) * 60 + Number(ms[2]!.replace(",", "."));
  const clock = /(\d+:\d{2}(?:[.,]\d)?)/.exec(t);
  if (clock) return parseTime(clock[1]!);
  const s = /(\d+(?:[.,]\d+)?)\s*(s|seg|segundos?)\b/.exec(t);
  if (s) return Number(s[1]!.replace(",", "."));
  return null;
}

const PERCENT = /(\d+(?:[.,]\d+)?)\s*%/;

export interface ReadNumbers {
  metrics: PlatformMetrics;
  /** End of the chart's time axis ("0:00 … 0:15"), when the OCR read it. */
  chartEnd: number | null;
  /** Labels found, for the "lido do print" note. */
  found: string[];
}

/** Picks the platform numbers out of the text the OCR read from a screenshot. */
export function readMetricsText(text: string): ReadNumbers {
  const lines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const metrics: PlatformMetrics = {};
  const sources: NonNullable<PlatformMetrics["sources"]> = {};
  const found: string[] = [];
  let chartEnd: number | null = null;
  for (let k = 0; k < lines.length; k++) {
    const line = lines[k]!;
    const f = fold(line);
    // The time axis under the chart: "0:00 0:15".
    const times = line.match(/\b\d{1,2}:\d{2}\b/g);
    if (times && times.length >= 2 && times[0] === "0:00") chartEnd = parseTime(times[times.length - 1]!) ?? chartEnd;
    if (NOT_A_METRIC.test(f)) continue;
    const hit = LABELS.find(([, re]) => re.test(f));
    if (!hit) continue;
    const [key] = hit;
    const label = line.replace(/[\d.,:%]+.*$/, "").trim() || line;
    // The value is on the same line after the label, or on the next line.
    const rest = line.slice(label.length);
    const next = lines[k + 1] ?? "";
    const pick = (read: (s: string) => number | null) => read(rest) ?? (LABELS.some(([, re]) => re.test(fold(next))) ? null : read(next));
    let value: number | null = null;
    if (key === "avgWatchSeconds") value = pick(readDuration);
    else if (key === "completionPct" || key.startsWith("src.")) value = pick((s) => (PERCENT.exec(s) ? Number(PERCENT.exec(s)![1]!.replace(",", ".")) : null));
    else value = pick(readCount);
    if (value === null) continue;
    if (key.startsWith("src.")) {
      const sk = key.slice(4) as SourceKey;
      if (sources[sk] == null && value <= 100) sources[sk] = value;
    } else if (metrics[key as MetricKey] == null) {
      if (key === "completionPct" && value > 100) continue;
      metrics[key as MetricKey] = value;
    } else continue;
    found.push(label);
  }
  if (Object.keys(sources).length) metrics.sources = sources;
  return { metrics, chartEnd, found };
}
