import { round, summarizeAudio, type FrameSample, type Measurements, type Preview } from "./measure";

/**
 * Desflopa: samples a video file on the device (docs/adr/0021). Frames are
 * read by seeking a <video> element and drawing a tiny grayscale copy on a
 * canvas; the sound is decoded with Web Audio. The file is only read: nothing
 * is uploaded, nothing is written next to it. Works the same in the computer
 * app, the Android app and the browser preview.
 */

/** Longest side of the copy each frame is measured on. */
const SIDE = 64;
const MAX_SAMPLES = 600;
const MAX_PREVIEWS = 60;
/** Decoding the sound of very long files would take too much memory on a phone. */
const MAX_AUDIO_SECONDS = 15 * 60;

export class VideoReadError extends Error {}

export interface Progress {
  (fraction: number, label: string): void;
}

function once(el: HTMLMediaElement, ok: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = () => {
      clearTimeout(timer);
      el.removeEventListener(ok, done);
      el.removeEventListener("error", fail);
      resolve();
    };
    const fail = () => {
      clearTimeout(timer);
      el.removeEventListener(ok, done);
      el.removeEventListener("error", fail);
      reject(new VideoReadError("Esse arquivo não abre aqui. Use o vídeo em MP4 (H.264), do jeito que foi postado."));
    };
    const timer = setTimeout(() => {
      el.removeEventListener(ok, done);
      el.removeEventListener("error", fail);
      reject(new VideoReadError("O vídeo demorou demais para responder. Tente de novo ou use um arquivo menor."));
    }, timeoutMs);
    el.addEventListener(ok, done);
    el.addEventListener("error", fail);
  });
}

async function seek(video: HTMLVideoElement, t: number) {
  const wait = once(video, "seeked", 8000);
  video.currentTime = t;
  await wait;
}

export async function openVideo(src: string): Promise<HTMLVideoElement> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  const loaded = once(video, "loadeddata", 20000);
  video.src = src;
  await loaded;
  if (!Number.isFinite(video.duration)) {
    // Some recordings do not say their length until the end is reached.
    await seek(video, 1e7);
  }
  if (!Number.isFinite(video.duration) || video.duration <= 0) throw new VideoReadError("Não deu para saber a duração deste vídeo.");
  if (!video.videoWidth) throw new VideoReadError("Esse arquivo não tem imagem que o aparelho consiga ler. Use o vídeo em MP4 (H.264).");
  return video;
}

/** Measures one frame against the previous one. */
function measure(px: Uint8ClampedArray, w: number, h: number, prev: { gray: Float32Array; hist: Float32Array } | null) {
  const n = w * h;
  const gray = new Float32Array(n);
  const hist = new Float32Array(32);
  let sum = 0;
  let centerSum = 0;
  let centerN = 0;
  const cx0 = Math.floor(w * 0.25);
  const cx1 = Math.ceil(w * 0.75);
  const cy0 = Math.floor(h * 0.2);
  const cy1 = Math.ceil(h * 0.7);
  for (let i = 0; i < n; i++) {
    const g = (0.299 * px[i * 4]! + 0.587 * px[i * 4 + 1]! + 0.114 * px[i * 4 + 2]!) / 255;
    gray[i] = g;
    sum += g;
    hist[Math.min(31, Math.floor(g * 32))]! += 1 / n;
    const x = i % w;
    const y = Math.floor(i / w);
    if (x >= cx0 && x < cx1 && y >= cy0 && y < cy1) {
      centerSum += g;
      centerN += 1;
    }
  }
  const luma = sum / n;
  let varSum = 0;
  for (let i = 0; i < n; i++) varSum += (gray[i]! - luma) ** 2;
  let diff = 0;
  let histDist = 0;
  if (prev) {
    for (let i = 0; i < n; i++) diff += Math.abs(gray[i]! - prev.gray[i]!);
    diff /= n;
    for (let b = 0; b < 32; b++) histDist += Math.abs(hist[b]! - prev.hist[b]!);
    histDist /= 2;
  }
  return {
    gray,
    hist,
    sample: { luma: round(luma, 3), center: round(centerN ? centerSum / centerN : luma, 3), contrast: round(Math.sqrt(varSum / n), 3), diff: round(diff, 4), hist: round(histDist, 3) },
  };
}

/**
 * Reads the frames (and, when possible, the sound) of a video file.
 * Progress goes from 0 to 1; `signal` stops it between frames.
 */
export async function analyzeVideo(file: File, onProgress: Progress, signal?: AbortSignal): Promise<Measurements> {
  const url = URL.createObjectURL(file);
  try {
    onProgress(0, "Abrindo o vídeo…");
    const video = await openVideo(url);
    const duration = video.duration;
    const landscape = video.videoWidth >= video.videoHeight;
    const w = landscape ? SIDE : Math.max(8, Math.round((SIDE * video.videoWidth) / video.videoHeight));
    const h = landscape ? Math.max(8, Math.round((SIDE * video.videoHeight) / video.videoWidth)) : SIDE;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new VideoReadError("O aparelho não deixou desenhar os quadros do vídeo.");
    const pw = landscape ? 160 : Math.round((160 * video.videoWidth) / video.videoHeight);
    const ph = landscape ? Math.round((160 * video.videoHeight) / video.videoWidth) : 160;
    const pcanvas = document.createElement("canvas");
    pcanvas.width = pw;
    pcanvas.height = ph;
    const pctx = pcanvas.getContext("2d")!;

    const step = round(Math.min(2, Math.max(0.25, duration / MAX_SAMPLES)), 3);
    const previewEvery = Math.max(1, duration / MAX_PREVIEWS);
    let nextPreview = 0;
    const frames: FrameSample[] = [];
    const previews: Preview[] = [];
    let prev: { gray: Float32Array; hist: Float32Array } | null = null;
    const times: number[] = [];
    for (let t = 0; t < duration - 0.05; t += step) times.push(round(t, 3));
    // The last moments matter for the ending (black or frozen frames).
    if (!times.length || duration - times[times.length - 1]! > 0.1) times.push(round(Math.max(0, duration - 0.05), 3));

    for (let k = 0; k < times.length; k++) {
      if (signal?.aborted) throw new DOMException("cancelado", "AbortError");
      const t = times[k]!;
      await seek(video, t);
      ctx.drawImage(video, 0, 0, w, h);
      let data: Uint8ClampedArray;
      try {
        data = ctx.getImageData(0, 0, w, h).data;
      } catch {
        throw new VideoReadError("O aparelho não deixou ler os quadros deste vídeo.");
      }
      const r = measure(data, w, h, prev);
      prev = { gray: r.gray, hist: r.hist };
      frames.push({ t, ...r.sample });
      if (t >= nextPreview && previews.length < MAX_PREVIEWS) {
        pctx.drawImage(video, 0, 0, pw, ph);
        previews.push({ t, src: pcanvas.toDataURL("image/jpeg", 0.6) });
        nextPreview = t + previewEvery;
      }
      if (k % 4 === 0) onProgress((0.85 * (k + 1)) / times.length, `Lendo a imagem… ${Math.round((100 * (k + 1)) / times.length)}%`);
    }
    video.removeAttribute("src");
    video.load();

    onProgress(0.88, "Lendo o som…");
    let audio: Measurements["audio"] = null;
    let audioNote: string | undefined;
    if (duration > MAX_AUDIO_SECONDS) {
      audioNote = "vídeos com mais de 15 minutos têm o som lido só no computador, numa próxima versão";
    } else {
      try {
        const buf = await file.arrayBuffer();
        const Offline = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
        const actx = new Offline(1, 1, 44100);
        const decoded = await actx.decodeAudioData(buf);
        const channels = Array.from({ length: Math.min(2, decoded.numberOfChannels) }, (_, i) => decoded.getChannelData(i));
        audio = summarizeAudio(channels, decoded.sampleRate);
      } catch {
        audioNote = "o arquivo não tem som ou o aparelho não conseguiu ler o formato do som";
      }
    }
    onProgress(1, "Pronto");
    return { v: 1, duration: round(duration, 3), width: video.videoWidth, height: video.videoHeight, step, frames, audio, audioNote, previews };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Reads an image file (a screenshot) into pixels for the curve tracer. */
export async function readImage(file: File, maxSide = 1400): Promise<{ raster: { width: number; height: number; data: Uint8ClampedArray }; url: string }> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Essa imagem não abre aqui. Use um print em PNG ou JPG."));
    img.src = url;
  });
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return { raster: { width: c.width, height: c.height, data: ctx.getImageData(0, 0, c.width, c.height).data }, url };
}
