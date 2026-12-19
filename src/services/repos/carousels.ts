/**
 * Carousel Studio (spec §11, ADR 0015): carousels for Instagram and TikTok,
 * kept apart from the Publisher. Slides hold text and, on the computer, a
 * reference to an image file (never a copy). A carousel can later become a
 * publication.
 */
import { uuidv7 } from "@/lib/ids";
import type { Statement } from "../db/types";
import { ValidationError, type Session } from "../session";

export const CAROUSEL_PLATFORMS = ["instagram", "tiktok"] as const;
export type CarouselPlatform = (typeof CAROUSEL_PLATFORMS)[number];

export const RATIOS = ["4:5", "1:1", "9:16"] as const;
export type Ratio = (typeof RATIOS)[number];

/** Export size in pixels for each shape (the platforms' recommended 1080 width). */
export const RATIO_SIZE: Record<Ratio, { w: number; h: number; label: string }> = {
  "4:5": { w: 1080, h: 1350, label: "Retrato 4:5" },
  "1:1": { w: 1080, h: 1080, label: "Quadrado 1:1" },
  "9:16": { w: 1080, h: 1920, label: "Tela cheia 9:16" },
};

export const LAYOUTS = ["cover", "text", "list", "image", "cta"] as const;
export type Layout = (typeof LAYOUTS)[number];

export const LAYOUT_LABEL: Record<Layout, string> = {
  cover: "Capa",
  text: "Texto",
  list: "Lista",
  image: "Imagem",
  cta: "Chamada final",
};

/**
 * Slide limits per platform. Instagram: 2 to 20 per carousel post (Instagram
 * Help Center, checked 19/12/2026). TikTok photo posts: up to 35 images.
 */
export const SLIDE_LIMITS: Record<CarouselPlatform, { min: number; max: number; source: string }> = {
  instagram: { min: 2, max: 20, source: "Instagram: um carrossel tem de 2 a 20 fotos ou vídeos." },
  tiktok: { min: 2, max: 35, source: "TikTok: publicações de fotos aceitam até 35 imagens." },
};

export const FONTS = ["sans", "serif"] as const;
export type Font = (typeof FONTS)[number];

export interface Theme {
  background: string;
  text: string;
  accent: string;
  font: Font;
  align: "left" | "center";
  /** "2/7" in a corner of every slide. */
  numbers: boolean;
  /** Small handle or brand line at the bottom, e.g. "@meucanal". */
  signature: string;
}

export const THEME_PRESETS: { id: string; name: string; theme: Omit<Theme, "signature" | "numbers"> }[] = [
  { id: "grafite", name: "Grafite", theme: { background: "#18191d", text: "#e9eaec", accent: "#f5b83d", font: "sans", align: "left" } },
  { id: "papel", name: "Papel", theme: { background: "#f6f1e7", text: "#1f1c17", accent: "#c2410c", font: "serif", align: "left" } },
  { id: "oceano", name: "Oceano", theme: { background: "#0f2a3d", text: "#f1f5f9", accent: "#38bdf8", font: "sans", align: "left" } },
  { id: "menta", name: "Menta", theme: { background: "#e6f4ec", text: "#10372a", accent: "#15803d", font: "sans", align: "center" } },
  { id: "vibrante", name: "Vibrante", theme: { background: "#4c1d95", text: "#ffffff", accent: "#facc15", font: "sans", align: "center" } },
];

export const DEFAULT_THEME: Theme = { ...THEME_PRESETS[0]!.theme, numbers: true, signature: "" };

export interface Slide {
  id: string;
  position: number;
  layout: Layout;
  heading: string;
  body: string;
  imagePath: string | null;
  background: string | null;
}

export interface Carousel {
  id: string;
  title: string;
  platform: CarouselPlatform;
  ratio: Ratio;
  theme: Theme;
  contentItemId: string | null;
  contentTitle: string | null;
  slideCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface CarouselDetail extends Carousel {
  slides: Slide[];
}

const HEX = /^#[0-9a-f]{6}$/i;

export function cleanColor(v: unknown, fallback: string): string {
  return typeof v === "string" && HEX.test(v) ? v.toLowerCase() : fallback;
}

export function parseTheme(json: string): Theme {
  let raw: Record<string, unknown> = {};
  try {
    const v = JSON.parse(json);
    if (v && typeof v === "object") raw = v;
  } catch {
    // A damaged value falls back to the default look; the slides are untouched.
  }
  return {
    background: cleanColor(raw.background, DEFAULT_THEME.background),
    text: cleanColor(raw.text, DEFAULT_THEME.text),
    accent: cleanColor(raw.accent, DEFAULT_THEME.accent),
    font: (FONTS as readonly unknown[]).includes(raw.font) ? (raw.font as Font) : DEFAULT_THEME.font,
    align: raw.align === "center" ? "center" : "left",
    numbers: typeof raw.numbers === "boolean" ? raw.numbers : DEFAULT_THEME.numbers,
    signature: typeof raw.signature === "string" ? raw.signature.slice(0, 60) : "",
  };
}

interface CarouselRow {
  id: string;
  title: string;
  platform: CarouselPlatform;
  ratio: Ratio;
  theme: string;
  content_item_id: string | null;
  content_title: string | null;
  slide_count: number;
  created_at: number;
  updated_at: number;
}

interface SlideRow {
  id: string;
  position: number;
  layout: Layout;
  heading: string;
  body: string;
  image_path: string | null;
  background: string | null;
}

const mapCarousel = (r: CarouselRow): Carousel => ({
  id: r.id,
  title: r.title,
  platform: r.platform,
  ratio: r.ratio,
  theme: parseTheme(r.theme),
  contentItemId: r.content_item_id,
  contentTitle: r.content_title,
  slideCount: r.slide_count,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const mapSlide = (r: SlideRow): Slide => ({
  id: r.id,
  position: r.position,
  layout: r.layout,
  heading: r.heading,
  body: r.body,
  imagePath: r.image_path,
  background: r.background,
});

const SELECT = `SELECT k.id, k.title, k.platform, k.ratio, k.theme, k.content_item_id, c.title AS content_title,
    (SELECT COUNT(*) FROM carousel_slides s WHERE s.carousel_id = k.id AND s.deleted_at IS NULL) AS slide_count,
    k.created_at, k.updated_at
  FROM carousels k LEFT JOIN content_items c ON c.id = k.content_item_id AND c.deleted_at IS NULL`;

function cleanTitle(title: string): string {
  const t = title.replace(/\s+/g, " ").trim();
  if (!t) throw new ValidationError("Dê um nome ao carrossel.");
  if (t.length > 120) throw new ValidationError("Use um nome com até 120 caracteres.");
  return t;
}

const clip = (v: string, max: number) => v.replace(/\r\n/g, "\n").slice(0, max);

export async function listCarousels(s: Session): Promise<Carousel[]> {
  const rows = await s.driver.select<CarouselRow>(`${SELECT} WHERE k.deleted_at IS NULL ORDER BY k.updated_at DESC`);
  return rows.map(mapCarousel);
}

export async function getCarousel(s: Session, id: string): Promise<CarouselDetail | null> {
  const rows = await s.driver.select<CarouselRow>(`${SELECT} WHERE k.id = ? AND k.deleted_at IS NULL`, [id]);
  if (!rows[0]) return null;
  const slides = await s.driver.select<SlideRow>(
    `SELECT id, position, layout, heading, body, image_path, background FROM carousel_slides
     WHERE carousel_id = ? AND deleted_at IS NULL ORDER BY position, id`,
    [id],
  );
  return { ...mapCarousel(rows[0]), slides: slides.map(mapSlide) };
}

/** A starting outline, so a new carousel opens with a cover, content and a closing call. */
export const STARTER_SLIDES: { layout: Layout; heading: string; body: string }[] = [
  { layout: "cover", heading: "", body: "" },
  { layout: "text", heading: "", body: "" },
  { layout: "list", heading: "", body: "" },
  { layout: "cta", heading: "", body: "" },
];

export interface NewCarousel {
  title: string;
  platform?: CarouselPlatform;
  ratio?: Ratio;
  theme?: Partial<Theme>;
  contentItemId?: string | null;
}

function slideInsert(s: Session, carouselId: string, position: number, slide: Partial<Slide>, now: number, id = uuidv7(now)): Statement {
  return {
    sql: `INSERT INTO carousel_slides (id, carousel_id, position, layout, heading, body, image_path, background, created_at, updated_at, device_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      id,
      carouselId,
      position,
      slide.layout ?? "text",
      clip(slide.heading ?? "", 200),
      clip(slide.body ?? "", 2000),
      slide.imagePath ?? null,
      slide.background ?? null,
      now,
      now,
      s.deviceId,
    ],
  };
}

export async function createCarousel(s: Session, input: NewCarousel): Promise<string> {
  const title = cleanTitle(input.title);
  const platform = input.platform ?? "instagram";
  if (!CAROUSEL_PLATFORMS.includes(platform)) throw new ValidationError("Plataforma inválida.");
  const ratio = input.ratio ?? "4:5";
  if (!RATIOS.includes(ratio)) throw new ValidationError("Formato inválido.");
  const theme = parseTheme(JSON.stringify({ ...DEFAULT_THEME, ...input.theme }));
  const now = s.now();
  const id = uuidv7(now);
  const statements: Statement[] = [
    {
      sql: `INSERT INTO carousels (id, title, platform, ratio, theme, content_item_id, created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [id, title, platform, ratio, JSON.stringify(theme), input.contentItemId ?? null, now, now, s.deviceId],
    },
    ...STARTER_SLIDES.map((sl, i) => slideInsert(s, id, i + 1, sl, now, uuidv7(now + i + 1))),
  ];
  await s.driver.batch(statements);
  return id;
}

export interface CarouselPatch {
  title?: string;
  platform?: CarouselPlatform;
  ratio?: Ratio;
  theme?: Partial<Theme>;
  contentItemId?: string | null;
}

async function current(s: Session, id: string): Promise<CarouselDetail> {
  const k = await getCarousel(s, id);
  if (!k) throw new ValidationError("Carrossel não encontrado.");
  return k;
}

function touch(s: Session, id: string, now: number): Statement {
  return {
    sql: "UPDATE carousels SET updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
    params: [now, s.deviceId, id],
  };
}

export async function updateCarousel(s: Session, id: string, patch: CarouselPatch): Promise<void> {
  const k = await current(s, id);
  const sets: string[] = [];
  const params: (string | number | null)[] = [];
  if (patch.title !== undefined) {
    sets.push("title = ?");
    params.push(cleanTitle(patch.title));
  }
  if (patch.platform !== undefined) {
    if (!CAROUSEL_PLATFORMS.includes(patch.platform)) throw new ValidationError("Plataforma inválida.");
    sets.push("platform = ?");
    params.push(patch.platform);
  }
  if (patch.ratio !== undefined) {
    if (!RATIOS.includes(patch.ratio)) throw new ValidationError("Formato inválido.");
    sets.push("ratio = ?");
    params.push(patch.ratio);
  }
  if (patch.theme !== undefined) {
    sets.push("theme = ?");
    params.push(JSON.stringify(parseTheme(JSON.stringify({ ...k.theme, ...patch.theme }))));
  }
  if (patch.contentItemId !== undefined) {
    sets.push("content_item_id = ?");
    params.push(patch.contentItemId);
  }
  if (!sets.length) return;
  const now = s.now();
  await s.driver.batch([
    {
      sql: `UPDATE carousels SET ${sets.join(", ")}, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?`,
      params: [...params, now, s.deviceId, id],
    },
  ]);
}

export async function addSlide(s: Session, carouselId: string, layout: Layout = "text", afterId?: string | null): Promise<string> {
  const k = await current(s, carouselId);
  const max = SLIDE_LIMITS.tiktok.max;
  if (k.slides.length >= max) throw new ValidationError(`Um carrossel tem no máximo ${max} slides.`);
  if (!LAYOUTS.includes(layout)) throw new ValidationError("Tipo de slide inválido.");
  const now = s.now();
  const id = uuidv7(now);
  await s.driver.batch([slideInsert(s, carouselId, positionAfter(k.slides, afterId), { layout }, now, id), touch(s, carouselId, now)]);
  return id;
}

/** Position between `afterId` and the next slide (the end when absent). */
function positionAfter(slides: Slide[], afterId?: string | null): number {
  if (!slides.length) return 1;
  const i = afterId ? slides.findIndex((x) => x.id === afterId) : -1;
  if (i < 0 || i === slides.length - 1) return slides.at(-1)!.position + 1;
  return (slides[i]!.position + slides[i + 1]!.position) / 2;
}

export async function duplicateSlide(s: Session, carouselId: string, slideId: string): Promise<string> {
  const k = await current(s, carouselId);
  const src = k.slides.find((x) => x.id === slideId);
  if (!src) throw new ValidationError("Slide não encontrado.");
  if (k.slides.length >= SLIDE_LIMITS.tiktok.max) throw new ValidationError(`Um carrossel tem no máximo ${SLIDE_LIMITS.tiktok.max} slides.`);
  const now = s.now();
  const id = uuidv7(now);
  await s.driver.batch([slideInsert(s, carouselId, positionAfter(k.slides, slideId), src, now, id), touch(s, carouselId, now)]);
  return id;
}

export interface SlidePatch {
  layout?: Layout;
  heading?: string;
  body?: string;
  imagePath?: string | null;
  background?: string | null;
}

export async function updateSlide(s: Session, carouselId: string, slideId: string, patch: SlidePatch): Promise<void> {
  const sets: string[] = [];
  const params: (string | number | null)[] = [];
  if (patch.layout !== undefined) {
    if (!LAYOUTS.includes(patch.layout)) throw new ValidationError("Tipo de slide inválido.");
    sets.push("layout = ?");
    params.push(patch.layout);
  }
  if (patch.heading !== undefined) {
    sets.push("heading = ?");
    params.push(clip(patch.heading, 200));
  }
  if (patch.body !== undefined) {
    sets.push("body = ?");
    params.push(clip(patch.body, 2000));
  }
  if (patch.imagePath !== undefined) {
    sets.push("image_path = ?");
    params.push(patch.imagePath);
  }
  if (patch.background !== undefined) {
    if (patch.background !== null && !HEX.test(patch.background)) throw new ValidationError("Cor inválida.");
    sets.push("background = ?");
    params.push(patch.background?.toLowerCase() ?? null);
  }
  if (!sets.length) return;
  const now = s.now();
  await s.driver.batch([
    {
      sql: `UPDATE carousel_slides SET ${sets.join(", ")}, updated_at = ?, version = version + 1, device_id = ?
            WHERE id = ? AND carousel_id = ? AND deleted_at IS NULL`,
      params: [...params, now, s.deviceId, slideId, carouselId],
    },
    touch(s, carouselId, now),
  ]);
}

/** Moves a slide to `index` (0-based) in the current order. */
export async function moveSlide(s: Session, carouselId: string, slideId: string, index: number): Promise<void> {
  const k = await current(s, carouselId);
  const order = k.slides.filter((x) => x.id !== slideId);
  if (order.length === k.slides.length) throw new ValidationError("Slide não encontrado.");
  const at = Math.max(0, Math.min(order.length, index));
  order.splice(at, 0, k.slides.find((x) => x.id === slideId)!);
  // Positions are rewritten 1..n: a carousel has at most 35 slides.
  const now = s.now();
  await s.driver.batch([
    ...order.map((x, i) => ({
      sql: "UPDATE carousel_slides SET position = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND position <> ?",
      params: [i + 1, now, s.deviceId, x.id, i + 1],
    })),
    touch(s, carouselId, now),
  ]);
}

export async function removeSlide(s: Session, carouselId: string, slideId: string): Promise<number> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE carousel_slides SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND carousel_id = ? AND deleted_at IS NULL",
      params: [now, now, s.deviceId, slideId, carouselId],
    },
    touch(s, carouselId, now),
  ]);
  return now;
}

export async function restoreSlide(s: Session, carouselId: string, slideId: string, deletedAt: number): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE carousel_slides SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at = ?",
      params: [now, s.deviceId, slideId, deletedAt],
    },
    touch(s, carouselId, now),
  ]);
}

export async function duplicateCarousel(s: Session, id: string): Promise<string> {
  const k = await current(s, id);
  const now = s.now();
  const copy = uuidv7(now);
  const title = `${k.title} (cópia)`.slice(0, 120);
  await s.driver.batch([
    {
      sql: `INSERT INTO carousels (id, title, platform, ratio, theme, content_item_id, created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [copy, title, k.platform, k.ratio, JSON.stringify(k.theme), k.contentItemId, now, now, s.deviceId],
    },
    ...k.slides.map((sl, i) => slideInsert(s, copy, i + 1, sl, now, uuidv7(now + i + 1))),
  ]);
  return copy;
}

export async function removeCarousel(s: Session, id: string): Promise<number> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE carousels SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL",
      params: [now, now, s.deviceId, id],
    },
  ]);
  return now;
}

export async function restoreCarousel(s: Session, id: string, deletedAt: number): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE carousels SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at = ?",
      params: [now, s.deviceId, id, deletedAt],
    },
  ]);
}

export type CarouselIssue = { level: "error" | "warning"; slide?: number; text: string };

/** What stops an export or a publication, and what is only worth a look. */
export function checkCarousel(k: CarouselDetail): CarouselIssue[] {
  const issues: CarouselIssue[] = [];
  const lim = SLIDE_LIMITS[k.platform];
  if (k.slides.length < lim.min) issues.push({ level: "error", text: `${lim.source} Este tem ${k.slides.length}.` });
  if (k.slides.length > lim.max) issues.push({ level: "error", text: `${lim.source} Este tem ${k.slides.length}.` });
  k.slides.forEach((sl, i) => {
    const n = i + 1;
    if (sl.layout === "image" && !sl.imagePath) issues.push({ level: "error", slide: n, text: `Slide ${n}: escolha uma imagem ou troque o tipo do slide.` });
    else if (sl.layout !== "image" && !sl.heading.trim() && !sl.body.trim()) issues.push({ level: "error", slide: n, text: `Slide ${n} está vazio.` });
    if (sl.heading.length > 90) issues.push({ level: "warning", slide: n, text: `Slide ${n}: título longo (${sl.heading.length} caracteres) fica pequeno para caber.` });
    if (sl.body.length > 450) issues.push({ level: "warning", slide: n, text: `Slide ${n}: texto longo (${sl.body.length} caracteres) fica pequeno para caber.` });
  });
  if (k.platform === "tiktok" && k.ratio !== "9:16") {
    issues.push({ level: "warning", text: "No TikTok, fotos em 9:16 ocupam a tela inteira; outros formatos ganham faixas." });
  }
  return issues;
}
