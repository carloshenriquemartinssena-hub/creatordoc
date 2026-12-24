import { round, summarizeAudio, type FrameSample, type Measurements, type Preview } from "./measure";

/**
 * Desflopa: samples a video file on the device (docs/adr/0021). Frames are
 * read by seeking a <video> element and drawing a tiny grayscale copy on a
 * canvas; the sound is decoded with Web Audio. The file is only read: nothing
 * is uploaded, nothing is written next to it. Works the same in the computer
 * app, the Android app and the browser preview. The app's CSP must allow
 * `media-src blob:` (src/app/csp.test.ts), or no video opens at all.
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
      reject(new VideoReadError("O aparelho não conseguiu mostrar a imagem deste vídeo."));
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

/** Opens the file in a <video>; `null` when this device cannot play it at all. */
async function openVideo(src: string): Promise<HTMLVideoElement | null> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  const loaded = once(video, "loadeddata", 20000);
  video.src = src;
  try {
    await loaded;
    if (!Number.isFinite(video.duration)) {
      // Some recordings do not say their length until the end is reached.
      await seek(video, 1e7);
    }
  } catch {
    return null;
  }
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

interface Picture {
  width: number;
  height: number;
  step: number;
  frames: FrameSample[];
  previews: Preview[];
}

/** Samples the frames of an open video. Throws VideoReadError when a frame cannot be read. */
async function readPicture(video: HTMLVideoElement, duration: number, onProgress: Progress, signal?: AbortSignal): Promise<Picture> {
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
  return { width: video.videoWidth, height: video.videoHeight, step, frames, previews };
}

/**
 * True when every sampled frame is flat black: the device opened the file
 * but could not decode its picture (a format it lacks), so the frames say
 * nothing about the video and must not be read as "dark" or "black ending".
 */
export function blankPicture(frames: FrameSample[]): boolean {
  return frames.length > 0 && frames.every((f) => f.luma < 0.02 && f.contrast < 0.01);
}

export const NO_PICTURE_NOTE = "este aparelho não conseguiu abrir a imagem deste arquivo";

/**
 * Reads the frames and the sound of a video file. Whatever the format, it
 * reads what the device can: when the picture does not open, the sound and
 * the numbers the person types still make an autopsy (docs/DESFLOPA-METODOLOGIA.md).
 * Progress goes from 0 to 1; `signal` stops it between frames.
 */
export async function analyzeVideo(file: File, onProgress: Progress, signal?: AbortSignal): Promise<Measurements> {
  const url = URL.createObjectURL(file);
  try {
    onProgress(0, "Abrindo o vídeo…");
    const video = await openVideo(url);
    let duration = video && Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    let picture: Picture | null = null;
    if (video && duration && video.videoWidth) {
      try {
        picture = await readPicture(video, duration, onProgress, signal);
        if (blankPicture(picture.frames)) picture = null;
      } catch (e) {
        if (!(e instanceof VideoReadError)) throw e;
        picture = null;
      }
    }
    if (video) {
      video.removeAttribute("src");
      video.load();
    }
    if (signal?.aborted) throw new DOMException("cancelado", "AbortError");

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
        if (!duration) duration = decoded.duration;
      } catch {
        audioNote = "o arquivo não tem som ou o aparelho não conseguiu ler o som dele";
      }
    }
    if (!duration || (!picture && !audio)) {
      throw new VideoReadError("Este aparelho não conseguiu abrir esse arquivo. Escolha o vídeo do jeito que ele está na galeria (o mesmo que você postou) e tente de novo.");
    }
    onProgress(1, "Pronto");
    return {
      v: 1,
      duration: round(duration, 3),
      width: picture?.width ?? 0,
      height: picture?.height ?? 0,
      step: picture?.step ?? 0,
      frames: picture?.frames ?? [],
      audio,
      audioNote,
      ...(picture ? {} : { imageNote: NO_PICTURE_NOTE }),
      previews: picture?.previews ?? [],
    };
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
