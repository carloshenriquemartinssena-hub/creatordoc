/**
 * Desflopa: objective measurements of a video (docs/adr/0021, layer
 * "Objetiva"). Everything here is plain arithmetic over numbers sampled on the
 * device (frames and audio); no AI and no network. The sampling itself lives in
 * `extract.ts` (browser APIs); this file stays pure so it can be tested.
 *
 * Thresholds are documented in docs/DESFLOPA-METODOLOGIA.md. Changing one
 * means bumping METHODOLOGY there and here.
 */

export const METHODOLOGY = 2;

/** One sampled frame, measured on a small grayscale copy (64×36). */
export interface FrameSample {
  /** Seconds from the start. */
  t: number;
  /** Mean brightness of the whole frame, 0–1. */
  luma: number;
  /** Mean brightness of the central area (where a face usually is), 0–1. */
  center: number;
  /** Standard deviation of brightness (contrast), 0–0.5. */
  contrast: number;
  /** Mean absolute pixel difference from the previous sample, 0–1 (movement). */
  diff: number;
  /** Histogram distance from the previous sample, 0–1 (a cut is a big jump). */
  hist: number;
}

export interface AudioSummary {
  /** Length of each window in `db`, seconds. */
  window: number;
  /** Loudness of each window (RMS, dBFS), from the start. */
  db: number[];
  /** Integrated loudness (ITU-R BS.1770), or null when the audio is all silence. */
  lufs: number | null;
  /** Highest absolute sample, 0–1. */
  peak: number;
  /** Runs of 3 or more samples stuck at full scale (clipping). */
  clippedRuns: number;
}

export interface Preview {
  t: number;
  /** Small JPEG as a data URL. */
  src: string;
}

export interface Measurements {
  v: 1;
  duration: number;
  width: number;
  height: number;
  /** Seconds between frame samples. */
  step: number;
  frames: FrameSample[];
  audio: AudioSummary | null;
  /** Why there is no audio reading, when there is none. */
  audioNote?: string;
  /** Why there are no frames, when the picture did not open on the device. */
  imageNote?: string;
  previews: Preview[];
}

// ─── Thresholds (docs/DESFLOPA-METODOLOGIA.md) ──────────────────────────────

/** Histogram jump that counts as a cut. */
export const CUT_HIST = 0.38;
/** A cut needs at least this much pixel change too (avoids fades counting twice). */
export const CUT_DIFF = 0.08;
/** Below this pixel change between samples, nothing visible is happening. */
export const STILL = 0.02;
/** Brightness under which an area reads as dark. */
export const DARK = 0.28;
/** Brightness of a black frame. */
export const BLACK = 0.06;
/** Silence: this many dB under the loud part of the audio (and never above −40 dBFS). */
export const SILENCE_BELOW_LOUD = 30;

// ─── Frames ─────────────────────────────────────────────────────────────────

export interface Shot {
  from: number;
  to: number;
  /** Mean movement inside the shot. */
  motion: number;
}

export interface Stretch {
  from: number;
  to: number;
}

export interface FrameReading {
  cuts: number[];
  shots: Shot[];
  /** Time of the first cut, or the duration when there is none. */
  firstCut: number;
  /** Mean shot length in seconds. */
  avgShot: number;
  /** Mean movement over the first 3 seconds. */
  hookMotion: number;
  meanLuma: number;
  meanCenter: number;
  meanContrast: number;
  /** Share of samples whose centre is dark, 0–1. */
  darkShare: number;
  /** Dark stretches of at least 2 s (centre under DARK). */
  dark: Stretch[];
  /** How much the light wobbles inside shots (std of brightness steps). */
  flicker: number;
  /** Shots of 5 s or more where almost nothing moves. */
  still: Stretch[];
  /** Black frames at the end, seconds. */
  tailBlack: number;
  /** Frozen frames at the end (no change at all), seconds. */
  tailFrozen: number;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const std = (xs: number[]) => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};

export function isCut(f: FrameSample): boolean {
  return f.hist >= CUT_HIST && f.diff >= CUT_DIFF;
}

export function readFrames(m: Measurements): FrameReading {
  const fs = m.frames;
  const end = m.duration;
  const cuts: number[] = [];
  for (const f of fs.slice(1)) {
    if (isCut(f) && (!cuts.length || f.t - cuts[cuts.length - 1]! >= 0.4)) cuts.push(f.t);
  }
  const bounds = [0, ...cuts, end];
  const shots: Shot[] = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const from = bounds[i]!;
    const to = bounds[i + 1]!;
    if (to - from <= 0) continue;
    // Movement inside the shot: samples after its first one (the first one carries the cut).
    const inside = fs.filter((f) => f.t > from + 1e-6 && f.t < to - 1e-6 && !isCut(f));
    shots.push({ from, to, motion: mean(inside.map((f) => f.diff)) });
  }
  const firstCut = cuts[0] ?? end;
  const hook = fs.filter((f) => f.t > 0 && f.t <= 3 && !isCut(f));

  const darkStretches = stretches(fs, (f) => f.center < DARK, m.step).filter((s) => s.to - s.from >= 2);

  // Light wobble: brightness steps between neighbours inside the same shot.
  const steps: number[] = [];
  for (let i = 1; i < fs.length; i++) if (!isCut(fs[i]!)) steps.push(fs[i]!.luma - fs[i - 1]!.luma);

  const still = shots.filter((s) => s.to - s.from >= 5 && s.motion < STILL).map((s) => ({ from: s.from, to: s.to }));

  let tailBlack = 0;
  for (let i = fs.length - 1; i >= 0 && fs[i]!.luma < BLACK; i--) tailBlack = end - fs[i]!.t;
  let tailFrozen = 0;
  for (let i = fs.length - 1; i > 0 && fs[i]!.diff < 0.002 && fs[i]!.hist < 0.01 && fs[i]!.luma >= BLACK; i--) tailFrozen = end - fs[i - 1]!.t;

  return {
    cuts,
    shots,
    firstCut,
    avgShot: shots.length ? end / shots.length : end,
    hookMotion: mean(hook.map((f) => f.diff)),
    meanLuma: mean(fs.map((f) => f.luma)),
    meanCenter: mean(fs.map((f) => f.center)),
    meanContrast: mean(fs.map((f) => f.contrast)),
    darkShare: fs.length ? fs.filter((f) => f.center < DARK).length / fs.length : 0,
    dark: darkStretches,
    flicker: std(steps),
    still,
    tailBlack: round(tailBlack, 2),
    tailFrozen: round(tailFrozen, 2),
  };
}

/** Maximal runs of samples where `test` holds, as time ranges. */
function stretches(fs: FrameSample[], test: (f: FrameSample) => boolean, step: number): Stretch[] {
  const out: Stretch[] = [];
  let start: number | null = null;
  for (const f of fs) {
    if (test(f)) start ??= f.t;
    else if (start !== null) {
      out.push({ from: start, to: f.t });
      start = null;
    }
  }
  if (start !== null && fs.length) out.push({ from: start, to: fs[fs.length - 1]!.t + step });
  return out;
}

// ─── Audio ──────────────────────────────────────────────────────────────────

export interface AudioReading {
  /** dBFS under which a window counts as silence. */
  threshold: number;
  /** Silence at the very start, seconds. */
  startSilence: number;
  /** Silences of 1.2 s or more that are not at the start or the end. */
  silences: Stretch[];
  lufs: number | null;
  peak: number;
  clippedRuns: number;
}

export function readAudio(a: AudioSummary, duration: number): AudioReading {
  const loud = percentile(a.db, 0.95);
  const threshold = Math.min(-40, Math.max(-60, loud - SILENCE_BELOW_LOUD));
  const silent = a.db.map((d) => d < threshold);
  const runs: Stretch[] = [];
  let start: number | null = null;
  silent.forEach((s, i) => {
    if (s) start ??= i * a.window;
    else if (start !== null) {
      runs.push({ from: start, to: i * a.window });
      start = null;
    }
  });
  if (start !== null) runs.push({ from: start, to: Math.min(duration, a.db.length * a.window) });
  const startSilence = runs[0]?.from === 0 ? runs[0].to : 0;
  const silences = runs.filter((r) => r.from > 0 && r.to < duration - 0.3 && r.to - r.from >= 1.2).map((r) => ({ from: round(r.from, 1), to: round(r.to, 1) }));
  return { threshold, startSilence: round(startSilence, 2), silences, lufs: a.lufs, peak: a.peak, clippedRuns: a.clippedRuns };
}

function percentile(xs: number[], p: number): number {
  if (!xs.length) return -100;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
}

/** RMS of each window, in dBFS (mixing all channels). */
export function windowDb(channels: Float32Array[], rate: number, window = 0.1): number[] {
  const n = Math.max(1, Math.round(rate * window));
  const len = channels[0]?.length ?? 0;
  const out: number[] = [];
  for (let start = 0; start < len; start += n) {
    const stop = Math.min(len, start + n);
    let sum = 0;
    for (const ch of channels) for (let i = start; i < stop; i++) sum += ch[i]! * ch[i]!;
    const ms = sum / ((stop - start) * channels.length);
    out.push(round(ms > 1e-12 ? 10 * Math.log10(ms) : -120, 1));
  }
  return out;
}

export function peakAndClipping(channels: Float32Array[]): { peak: number; clippedRuns: number } {
  let peak = 0;
  let clippedRuns = 0;
  for (const ch of channels) {
    let run = 0;
    for (let i = 0; i < ch.length; i++) {
      const v = Math.abs(ch[i]!);
      if (v > peak) peak = v;
      if (v >= 0.999) {
        run += 1;
        if (run === 3) clippedRuns += 1;
      } else run = 0;
    }
  }
  return { peak: round(peak, 4), clippedRuns };
}

/**
 * Integrated loudness, ITU-R BS.1770-4: K-weighting (two biquads whose
 * coefficients are derived for any sample rate), 400 ms blocks with 75%
 * overlap, absolute gate at −70 LUFS and relative gate at −10 LU.
 */
export function integratedLoudness(channels: Float32Array[], rate: number): number | null {
  if (!channels[0]?.length) return null;
  const weighted = channels.map((ch) => kWeight(ch, rate));
  const block = Math.round(0.4 * rate);
  const hop = Math.round(0.1 * rate);
  const len = weighted[0]!.length;
  const blocks: number[] = [];
  for (let start = 0; start + block <= len; start += hop) {
    let z = 0;
    for (const ch of weighted) {
      let sum = 0;
      for (let i = start; i < start + block; i++) sum += ch[i]! * ch[i]!;
      z += sum / block;
    }
    blocks.push(z);
  }
  if (!blocks.length) return null;
  const lk = (z: number) => -0.691 + 10 * Math.log10(z);
  const abs = blocks.filter((z) => z > 0 && lk(z) > -70);
  if (!abs.length) return null;
  const relGate = lk(mean(abs)) - 10;
  const rel = abs.filter((z) => lk(z) > relGate);
  return round(lk(mean(rel)), 1);
}

function kWeight(x: Float32Array, fs: number): Float32Array {
  // Stage 1: high shelf (head effects).
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / fs);
  const Vh = 10 ** (G / 20);
  const Vb = Vh ** 0.4996667741545416;
  let a0 = 1 + K / Q + K * K;
  const s1 = {
    b0: (Vh + (Vb * K) / Q + K * K) / a0,
    b1: (2 * (K * K - Vh)) / a0,
    b2: (Vh - (Vb * K) / Q + K * K) / a0,
    a1: (2 * (K * K - 1)) / a0,
    a2: (1 - K / Q + K * K) / a0,
  };
  // Stage 2: high pass (RLB).
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / fs);
  a0 = 1 + K / Q + K * K;
  const s2 = { b0: 1, b1: -2, b2: 1, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0 };
  return biquad(biquad(x, s1), s2);
}

function biquad(x: Float32Array, c: { b0: number; b1: number; b2: number; a1: number; a2: number }): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = c.b0 * x[i]! + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    x2 = x1;
    x1 = x[i]!;
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}

export function summarizeAudio(channels: Float32Array[], rate: number): AudioSummary {
  return {
    window: 0.1,
    db: windowDb(channels, rate, 0.1),
    lufs: integratedLoudness(channels, rate),
    ...peakAndClipping(channels),
  };
}

// ─── Small helpers shared by the screens ────────────────────────────────────

export function round(x: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}

/** "0:04", "1:12". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** "4,1 s". */
export function secs(seconds: number): string {
  return `${seconds.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`;
}

/** Defensive reading of stored measurements (they come from JSON). */
export function parseMeasurements(text: string): Measurements | null {
  try {
    const v = JSON.parse(text) as Partial<Measurements>;
    if (!v || v.v !== 1 || typeof v.duration !== "number" || !Array.isArray(v.frames)) return null;
    return {
      v: 1,
      duration: v.duration,
      width: Number(v.width) || 0,
      height: Number(v.height) || 0,
      step: Number(v.step) || 0.25,
      frames: v.frames.filter((f) => f && typeof f.t === "number"),
      audio: v.audio && Array.isArray(v.audio.db) ? v.audio : null,
      audioNote: typeof v.audioNote === "string" ? v.audioNote : undefined,
      imageNote: typeof v.imageNote === "string" ? v.imageNote : undefined,
      previews: Array.isArray(v.previews) ? v.previews.filter((p) => p && typeof p.src === "string" && p.src.startsWith("data:image/")) : [],
    };
  } catch {
    return null;
  }
}
