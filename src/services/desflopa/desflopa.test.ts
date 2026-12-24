import { describe, expect, it } from "vitest";
import { dominantColor, findDrops, formatRetention, parseRetention, parseTime, retentionAt, traceCurve, type Raster } from "./curve";
import { diagnose, summary, whatChanged, wordsPerMinute } from "./diagnose";
import { blankPicture, NO_PICTURE_NOTE } from "./extract";
import { integratedLoudness, readAudio, readFrames, summarizeAudio, type FrameSample, type Measurements } from "./measure";

/** A synthetic video: `shots` gives each shot's length; `still` makes shots motionless. */
function video(opts: { duration: number; cutsAt?: number[]; motion?: number; luma?: number; center?: number; tailBlack?: number; audio?: Measurements["audio"] }): Measurements {
  const step = 0.25;
  const frames: FrameSample[] = [];
  for (let t = 0; t <= opts.duration - 0.05 + 1e-9; t += step) {
    const tt = Math.round(t * 1000) / 1000;
    const cut = (opts.cutsAt ?? []).some((c) => Math.abs(c - tt) < step / 2);
    const black = opts.tailBlack && tt >= opts.duration - opts.tailBlack;
    frames.push({
      t: tt,
      luma: black ? 0.01 : (opts.luma ?? 0.5),
      center: black ? 0.01 : (opts.center ?? opts.luma ?? 0.5),
      contrast: 0.2,
      diff: tt === 0 ? 0 : cut ? 0.3 : (opts.motion ?? 0.05),
      hist: tt === 0 ? 0 : cut ? 0.6 : 0.02,
    });
  }
  return { v: 1, duration: opts.duration, width: 1080, height: 1920, step, frames, audio: opts.audio ?? null, previews: [] };
}

function sine(seconds: number, amp: number, rate = 48000, freq = 1000): Float32Array {
  const x = new Float32Array(Math.round(seconds * rate));
  for (let i = 0; i < x.length; i++) x[i] = amp * Math.sin((2 * Math.PI * freq * i) / rate);
  return x;
}

describe("measure", () => {
  it("finds cuts, shots, still stretches and black endings", () => {
    const m = video({ duration: 20, cutsAt: [5, 6, 12], motion: 0.005, tailBlack: 1 });
    const f = readFrames(m);
    expect(f.cuts).toEqual([5, 6, 12]);
    expect(f.firstCut).toBe(5);
    expect(f.avgShot).toBe(5);
    expect(f.still.map((s) => [s.from, s.to])).toEqual([
      [0, 5],
      [6, 12],
      [12, 20],
    ]);
    expect(f.tailBlack).toBeGreaterThanOrEqual(1);
  });

  it("measures loudness like ITU-R BS.1770 (a 1 kHz sine at full scale is −3 LUFS)", () => {
    expect(integratedLoudness([sine(3, 1)], 48000)).toBeCloseTo(-3, 0);
    expect(integratedLoudness([sine(3, 0.1)], 48000)).toBeCloseTo(-23, 0);
    expect(integratedLoudness([sine(3, 0.1, 44100)], 44100)).toBeCloseTo(-23, 0);
    expect(integratedLoudness([new Float32Array(48000)], 48000)).toBeNull();
  });

  it("finds silence at the start and in the middle, and clipping", () => {
    const rate = 8000;
    const parts = [new Float32Array(rate * 1), sine(3, 0.3, rate, 300), new Float32Array(rate * 2), sine(3, 0.3, rate, 300)];
    const x = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) {
      x.set(p, o);
      o += p.length;
    }
    x.fill(1, rate * 2, rate * 2 + 20); // a burst stuck at full scale, inside the sound
    const a = readAudio(summarizeAudio([x], rate), 9);
    expect(a.startSilence).toBeCloseTo(1, 1);
    expect(a.silences).toEqual([{ from: 4, to: 6 }]);
    expect(a.clippedRuns).toBe(1);
  });
});

describe("retention curve", () => {
  it("reads points typed by hand and starts every curve at 100%", () => {
    const { points, bad } = parseRetention("0:04 62%\n0:10 - 40\n15s: 35%\nlixo\n1:02 20");
    expect(bad).toEqual(["lixo"]);
    expect(points).toEqual([
      { t: 0, pct: 100 },
      { t: 4, pct: 62 },
      { t: 10, pct: 40 },
      { t: 15, pct: 35 },
      { t: 62, pct: 20 },
    ]);
    expect(formatRetention(points.slice(0, 2))).toBe("0:00 100%\n0:04 62%");
    expect(retentionAt(points, 2)).toBe(81);
  });

  it("reads the average watch time the way each platform writes it", () => {
    expect(parseTime("8,6 s")).toBe(8.6);
    expect(parseTime("8.6s")).toBe(8.6);
    expect(parseTime("0:24")).toBe(24);
    expect(parseTime("1:05")).toBe(65);
    expect(parseTime("12 segundos")).toBe(12);
    expect(parseTime("muito")).toBeNull();
  });

  it("keeps tenths of a second when writing points back", () => {
    const text = formatRetention([{ t: 0, pct: 100 }, { t: 2.25, pct: 95.84 }, { t: 4, pct: 50 }, { t: 61.5, pct: 30 }]);
    expect(text).toBe("0:00 100%\n0:02,3 95,8%\n0:04 50%\n1:01,5 30%");
    expect(parseRetention(text).points.map((p) => p.t)).toEqual([0, 2.3, 4, 61.5]);
  });

  it("points at the stretches where people left fast", () => {
    const { points } = parseRetention("0:00 100\n0:02 96\n0:04 62\n0:20 55\n0:22 40\n0:30 36");
    const drops = findDrops(points);
    expect(drops[0]).toMatchObject({ from: 2, to: 4, loss: 34 });
    expect(drops[1]).toMatchObject({ from: 20, to: 22, loss: 15 });
    expect(drops).toHaveLength(2);
  });

  it("traces a line from a screenshot", () => {
    // 100×60 white image with a red line going from (10,10) to (90,50).
    const width = 100;
    const height = 60;
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    for (let x = 10; x <= 90; x++) {
      const y = Math.round(10 + ((x - 10) * 40) / 80);
      for (const yy of [y, y + 1]) {
        const i = (yy * width + x) * 4;
        data[i] = 230;
        data[i + 1] = 30;
        data[i + 2] = 30;
      }
    }
    const img: Raster = { width, height, data };
    const box = { left: 10, top: 10, right: 90, bottom: 50 };
    const color = dominantColor(img, box)!;
    expect(color[0]).toBeGreaterThan(200);
    const pts = traceCurve(img, box, color, { duration: 30 }, 5);
    expect(pts[0]!.t).toBe(0);
    expect(pts[0]!.pct).toBeGreaterThan(95);
    expect(pts[4]!.t).toBe(30);
    expect(pts[4]!.pct).toBeLessThan(5);
    expect(pts[2]!.pct).toBeGreaterThan(45);
    expect(pts[2]!.pct).toBeLessThan(55);
  });
});

describe("diagnose", () => {
  const empty = { metrics: {}, script: "", hit: null, ai: null };

  it("ranks a slow opening first when the audience leaves there, with evidence", () => {
    const m = video({ duration: 30, cutsAt: [4.25, 10, 16, 22], motion: 0.01 });
    const { points } = parseRetention("0:00 100\n0:01 97\n0:04 59\n0:30 30");
    const hit = { name: "hit", measurements: video({ duration: 30, cutsAt: [1.25, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27], motion: 0.05 }), metrics: {}, retention: [] };
    const d = diagnose({ ...empty, measurements: m, retention: points, hit });
    expect(d.verdict).toBe("video");
    const top = d.causes[0]!;
    expect(top.id).toBe("hook.slow");
    expect(top.confidence).toBe("alta");
    expect(top.evidence.join(" ")).toContain("sem corte");
    expect(top.evidence.join(" ")).toContain("1,3 s");
    expect(d.comparison.find((c) => c.label === "Primeiro corte")).toEqual({ label: "Primeiro corte", mine: "4,3 s", hit: "1,3 s" });
    expect(summary(d)).toContain("gancho lento");
    const still = { ...hit, measurements: video({ duration: 30, cutsAt: [], motion: 0.05 }) };
    expect(diagnose({ ...empty, measurements: m, retention: points, hit: still }).comparison[0]).toEqual({ label: "Primeiro corte", mine: "4,3 s", hit: "sem corte" });
    expect(d.notEvaluated.some((n) => n.includes("conecte uma IA"))).toBe(true);
  });

  it("never blames a drop on something that only happens after it", () => {
    const m = video({ duration: 30, cutsAt: [1.25, 3, 5, 7, 9, 20, 22, 24, 26, 28], motion: 0.01 });
    const { points } = parseRetention("0:00 100\n0:02 97\n0:04 59\n0:30 40");
    const d = diagnose({ ...empty, measurements: m, retention: points });
    const still = d.causes.find((c) => c.id.startsWith("visual.still"))!;
    expect(still.at!.from).toBeGreaterThanOrEqual(9);
    expect(still.confidence).not.toBe("alta");
    expect(still.evidence.join(" ")).not.toContain("0:02 e 0:04");
    expect(d.causes.find((c) => c.id.startsWith("drop."))?.title).toContain("0:02");
  });

  it("does not invent a problem for a healthy video: it points to distribution", () => {
    const m = video({ duration: 20, cutsAt: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19], motion: 0.05 });
    const { points } = parseRetention("0:00 100\n0:03 82\n0:10 70\n0:20 55");
    const d = diagnose({ ...empty, measurements: m, retention: points, metrics: { views: 300, sources: { fyp: 12 } } });
    expect(d.verdict).toBe("distribution");
    expect(d.causes.every((c) => c.confidence === "baixa")).toBe(true);
    expect(d.distributionNotes[0]).toContain("12%");
    expect(summary(d)).toContain("distribuição");
  });

  it("says the diagnosis is partial without the curve, and lists a drop it cannot explain", () => {
    const m = video({ duration: 20, cutsAt: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19], motion: 0.05 });
    const partial = diagnose({ ...empty, measurements: m, retention: [] });
    expect(partial.notEvaluated[0]).toContain("Curva de retenção");
    const { points } = parseRetention("0:00 100\n0:03 90\n0:10 85\n0:12 60\n0:20 55");
    const d = diagnose({ ...empty, measurements: m, retention: points });
    expect(d.causes.find((c) => c.id.startsWith("drop."))?.title).toContain("0:10");
    expect(diagnose({ ...empty, measurements: null, retention: [] }).verdict).toBe("incomplete");
  });

  it("brings dark images, quiet audio and AI readings in, with AI never above média", () => {
    const m = video({ duration: 20, cutsAt: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19], motion: 0.05, center: 0.15, audio: { window: 0.1, db: Array(200).fill(-30), lufs: -27, peak: 0.2, clippedRuns: 0 } });
    const d = diagnose({
      ...empty,
      measurements: m,
      retention: [],
      ai: { provider: "x", model: "modelo", at: 1, script: "", captionLine: "", causes: [{ factor: "cta", title: "CTA genérico", from: 18, to: 20, evidence: "\"segue aí\"", confidence: "alta", fix: "Peça algo concreto." }] },
    });
    const ids = d.causes.map((c) => c.id);
    expect(ids).toContain("light.dark");
    expect(ids).toContain("audio.quiet");
    const ai = d.causes.find((c) => c.source === "ai")!;
    expect(ai.confidence).toBe("média");
    expect(ai.evidence.at(-1)).toContain("modelo");
  });

  it("still works when the picture did not open: sound, curve and numbers only, no image cause", () => {
    const rate = 8000;
    const parts = [new Float32Array(rate * 2), sine(18, 0.3, rate, 300)];
    const x = new Float32Array(rate * 20);
    x.set(parts[0]!, 0);
    x.set(parts[1]!, rate * 2);
    const sound = summarizeAudio([x], rate);
    const m: Measurements = { v: 1, duration: 20, width: 0, height: 0, step: 0, frames: [], audio: sound, imageNote: NO_PICTURE_NOTE, previews: [] };
    const { points } = parseRetention("0:00 100\n0:01 90\n0:03 55\n0:12 50\n0:14 30\n0:20 25");
    const hit = { name: "hit", measurements: video({ duration: 20, cutsAt: [1, 3, 5], motion: 0.05 }), metrics: {}, retention: [] };
    const d = diagnose({ ...empty, measurements: m, retention: points, hit });
    expect(d.verdict).toBe("video");
    expect(d.frames).toBeNull();
    expect(d.causes.map((c) => c.factor)).not.toContain("visual");
    expect(d.causes.some((c) => ["hook.slow", "light.dark", "pace.slow", "ending.black", "ending.frozen"].includes(c.id))).toBe(false);
    // The silent start is still found, and tied to the drop it comes before.
    const silent = d.causes.find((c) => c.id === "hook.silent")!;
    expect(silent.confidence).toBe("alta");
    const drop = d.causes.find((c) => c.id.startsWith("drop."))!;
    expect(drop.title).toBe("Queda entre 0:12 e 0:14 sem causa no som");
    expect(drop.evidence.join(" ")).toContain("a imagem não foi lida");
    expect(d.notEvaluated[0]).toContain(NO_PICTURE_NOTE);
    expect(d.comparison.some((c) => c.label === "Primeiro corte")).toBe(false);
  });

  it("treats a picture that came out all black and flat as not read", () => {
    const black = Array.from({ length: 40 }, (_, i) => ({ t: i * 0.5, luma: 0, center: 0, contrast: 0, diff: 0, hist: 0 }));
    expect(blankPicture(black)).toBe(true);
    // A real video that starts or ends in black is still a picture.
    const real = video({ duration: 20, cutsAt: [5], tailBlack: 3 }).frames;
    expect(blankPicture(real)).toBe(false);
    expect(blankPicture([])).toBe(false);
  });

  it("lets the platform numbers change the diagnosis, even without the curve", () => {
    const m = video({ duration: 20, cutsAt: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19], motion: 0.05 });
    const before = diagnose({ ...empty, measurements: m, retention: [] });
    expect(before.partial).toBe(true);
    // Most people gone in 4 of 20 seconds: the opening is to blame.
    const low = diagnose({ ...empty, measurements: m, retention: [], metrics: { avgWatchSeconds: 4, views: 1000, likes: 10 } });
    expect(low.partial).toBe(false);
    expect(low.verdict).toBe("video");
    expect(low.causes[0]!.id).toBe("numbers.early");
    expect(low.causes[0]!.evidence[0]).toContain("20%");
    expect(low.numbers.find((n) => n.label === "Retenção média")).toMatchObject({ value: "20%", tone: "bad" });
    expect(low.numbers.find((n) => n.label === "Interações por visualização")).toMatchObject({ value: "1%", tone: "bad" });
    expect(whatChanged(before, low)).toContain("A maioria sai cedo");
    // Watched 13 of 20 seconds and liked a lot: the video is fine, the reach was not.
    const high = diagnose({ ...empty, measurements: m, retention: [], metrics: { avgWatchSeconds: 13, views: 400, likes: 30, shares: 4, saves: 3 } });
    expect(high.verdict).toBe("distribution");
    expect(high.numbers.find((n) => n.label === "Compartilhados e salvos")).toMatchObject({ value: "17,5 a cada mil", tone: "good" });
    expect(high.distributionNotes.join(" ")).toContain("Quem viu gostou");
    expect(whatChanged(before, high)).toContain("distribuição");
    // A curve that looks healthy does not win over an average that says most left early.
    const { points } = parseRetention("0:00 100\n0:03 82\n0:10 70\n0:20 55");
    expect(diagnose({ ...empty, measurements: m, retention: points }).verdict).toBe("distribution");
    expect(diagnose({ ...empty, measurements: m, retention: points, metrics: { avgWatchSeconds: 5 } }).verdict).toBe("video");
    expect(whatChanged(high, high)).toBeNull();
  });

  it("counts words per minute only with enough text", () => {
    expect(wordsPerMinute("pouca coisa", 30)).toBeNull();
    expect(wordsPerMinute(Array(50).fill("palavra").join(" "), 30)).toBe(100);
  });
});

describe("script comparison", () => {
  it("marks what was added and removed, word by word", async () => {
    const { diffWords } = await import("./diff");
    expect(diffWords("Oi gente, hoje vou ensinar pão", "Pão em 10 minutos: hoje vou ensinar pão")).toEqual([
      { kind: "removed", text: "Oi gente, " },
      { kind: "added", text: "Pão em 10 minutos: " },
      { kind: "same", text: "hoje vou ensinar pão" },
    ]);
  });
});
