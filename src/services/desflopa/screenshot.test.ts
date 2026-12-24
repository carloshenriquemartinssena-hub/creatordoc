import { describe, expect, it } from "vitest";
import type { Raster } from "./curve";
import { findCurve, readCount, readDuration, readMetricsText } from "./screenshot";

type Rgb = [number, number, number];

function canvas(w: number, h: number, bg: Rgb): Raster & { set: (x: number, y: number, c: Rgb) => void } {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([...bg, 255], i * 4);
  return { width: w, height: h, data, set: (x, y, c) => x >= 0 && y >= 0 && x < w && y < h && data.set([...c, 255], (Math.round(y) * w + Math.round(x)) * 4) };
}

/** Retention: 100% → 60% at 20% of the way, then slowly to 40%. */
const shape = (f: number) => (f < 0.2 ? 100 - (40 * f) / 0.2 : 60 - (20 * (f - 0.2)) / 0.8);

function chart(opts: { bg: Rgb; line: Rgb; grid?: Rgb; fill?: Rgb; text?: Rgb }) {
  const img = canvas(600, 900, opts.bg);
  const left = 60,
    right = 560,
    top = 300,
    bottom = 600;
  // Some text-like blocks and a coloured button elsewhere on the screen.
  if (opts.text) for (let y = 80; y < 110; y++) for (let x = 40; x < 300; x += 3) img.set(x, y, opts.text);
  for (let y = 780; y < 830; y++) for (let x = 200; x < 400; x++) img.set(x, y, opts.line);
  if (opts.grid) for (let k = 0; k <= 4; k++) for (let x = left; x <= right; x++) img.set(x, top + (k * (bottom - top)) / 4, opts.grid);
  for (let x = left; x <= right; x++) {
    const y = top + ((100 - shape((x - left) / (right - left))) / 100) * (bottom - top);
    if (opts.fill) for (let yy = Math.ceil(y) + 3; yy < bottom; yy++) img.set(x, yy, opts.fill);
    for (let t = -2; t <= 2; t++) img.set(x, y + t, opts.line);
  }
  return img;
}

describe("reading a screenshot without taps", () => {
  it("finds the curve and the floor on a dark chart with grid lines", () => {
    const found = findCurve(chart({ bg: [18, 18, 18], line: [254, 44, 85], grid: [60, 60, 60], text: [200, 200, 200] }), 15)!;
    expect(found).not.toBeNull();
    const at = (t: number) => found.points.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    expect(found.points[0]).toEqual({ t: 0, pct: 100 });
    expect(Math.abs(at(3).pct - 60)).toBeLessThan(4);
    expect(Math.abs(at(15).pct - 40)).toBeLessThan(4);
  });

  it("uses the tinted area under the line when there is no grid", () => {
    const found = findCurve(chart({ bg: [250, 250, 250], line: [30, 110, 240], fill: [210, 228, 252] }), 30)!;
    expect(found).not.toBeNull();
    const last = found.points[found.points.length - 1]!;
    expect(Math.abs(last.pct - 40)).toBeLessThan(5);
  });

  it("gives up instead of guessing when there is no line", () => {
    const img = canvas(400, 600, [20, 20, 20]);
    for (let y = 100; y < 140; y++) for (let x = 50; x < 350; x++) img.set(x, y, [254, 44, 85]);
    expect(findCurve(img, 15)).toBeNull();
  });

  it("reads the numbers next to the labels, the way each platform writes them", () => {
    // Text as the OCR read a TikTok screen.
    const tiktok = readMetricsText(
      "Visão geral Espectadores Engajamento\nVisualizações de vídeo\n\n12,4 mil\n\nTempo total de reprodução\n21h:3m:5s\n\nTempo médio assistido\n\n6,1s\n\nAssistiu ao video completo\n\n8,42%\n\nNovos seguidores\n\n37\n\nTaxa de retenção\n\n0:00 0:15",
    );
    expect(tiktok.metrics).toEqual({ views: 12400, avgWatchSeconds: 6.1, completionPct: 8.42 });
    expect(tiktok.chartEnd).toBe(15);
    const ig = readMetricsText("Visualizações 1.532\nTempo médio de visualização 0:07\nCurtidas 88\nCompartilhamentos 12\nSalvos 9\nComentários 4");
    expect(ig.metrics).toEqual({ views: 1532, avgWatchSeconds: 7, likes: 88, shares: 12, saves: 9, comments: 4 });
    const yt = readMetricsText("Views\n2.1K\nAverage view duration\n0:24\nFor You 64%\nSearch 3,5%");
    expect(yt.metrics.views).toBe(2100);
    expect(yt.metrics.avgWatchSeconds).toBe(24);
    expect(yt.metrics.sources).toEqual({ fyp: 64, search: 3.5 });
  });

  it("understands counts and durations in Portuguese and English", () => {
    expect(readCount("12,4 mil")).toBe(12400);
    expect(readCount("1,2 mi")).toBe(1200000);
    expect(readCount("12.345")).toBe(12345);
    expect(readCount("1.2K")).toBe(1200);
    expect(readCount("37")).toBe(37);
    expect(readDuration("6,1s")).toBe(6.1);
    expect(readDuration("0:24")).toBe(24);
    expect(readDuration("1min 5s")).toBe(65);
    expect(readDuration("sem tempo")).toBeNull();
  });
});
