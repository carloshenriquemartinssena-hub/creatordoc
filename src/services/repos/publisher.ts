/**
 * Publisher, first stage (spec §9, ADR 0015): prepare a publication once,
 * adapt and check it per destination, and finish each destination in the
 * platform's own app. Each destination has its own text, date and status, so
 * a problem on one never holds back the others. Nothing here publishes by
 * itself: "published" is set by the person, optionally with the post's link.
 */
import { uuidv7 } from "@/lib/ids";
import { LIMITS, REFERENCES } from "../preflight/quality";
import { charCount, hashtags, utf8Bytes } from "../preflight/text";
import type { Statement } from "../db/types";
import { ValidationError, type Session } from "../session";
import { cleanPlatforms, getContent, PLATFORM_FORMATS, PLATFORMS, type Platform } from "./content";
import { getCarousel } from "./carousels";

export const TARGET_STATUSES = ["draft", "scheduled", "requires_user_action", "published", "skipped"] as const;
export type TargetStatus = (typeof TARGET_STATUSES)[number];

export const TARGET_STATUS_LABEL: Record<TargetStatus, string> = {
  draft: "Rascunho",
  scheduled: "Agendado",
  requires_user_action: "Concluir no app oficial",
  published: "Publicado",
  skipped: "Não vai publicar",
};

/** Where each platform's own upload starts (opened by "Concluir no app oficial"). */
export const UPLOAD_URL: Record<Platform, string> = {
  youtube: "https://studio.youtube.com/",
  tiktok: "https://www.tiktok.com/upload",
  instagram: "https://www.instagram.com/",
};

export interface Target {
  id: string;
  platform: Platform;
  format: string;
  title: string;
  /** Null: uses the publication's caption. */
  caption: string | null;
  scheduledAt: number | null;
  scheduledTz: string | null;
  status: TargetStatus;
  publishedAt: number | null;
  publishedUrl: string;
}

export interface Publication {
  id: string;
  title: string;
  caption: string;
  filePath: string | null;
  contentItemId: string | null;
  contentTitle: string | null;
  carouselId: string | null;
  carouselTitle: string | null;
  targets: Target[];
  createdAt: number;
  updatedAt: number;
}

interface PubRow {
  id: string;
  title: string;
  caption: string;
  file_path: string | null;
  content_item_id: string | null;
  content_title: string | null;
  carousel_id: string | null;
  carousel_title: string | null;
  created_at: number;
  updated_at: number;
}

interface TargetRow {
  id: string;
  publication_id: string;
  platform: Platform;
  format: string;
  title: string;
  caption: string | null;
  scheduled_at: number | null;
  scheduled_tz: string | null;
  status: TargetStatus;
  published_at: number | null;
  published_url: string;
}

const mapTarget = (r: TargetRow): Target => ({
  id: r.id,
  platform: r.platform,
  format: r.format,
  title: r.title,
  caption: r.caption,
  scheduledAt: r.scheduled_at,
  scheduledTz: r.scheduled_tz,
  status: r.status,
  publishedAt: r.published_at,
  publishedUrl: r.published_url,
});

const SELECT = `SELECT p.id, p.title, p.caption, p.file_path, p.content_item_id, c.title AS content_title,
    p.carousel_id, k.title AS carousel_title, p.created_at, p.updated_at
  FROM publications p
  LEFT JOIN content_items c ON c.id = p.content_item_id AND c.deleted_at IS NULL
  LEFT JOIN carousels k ON k.id = p.carousel_id AND k.deleted_at IS NULL`;

async function withTargets(s: Session, rows: PubRow[]): Promise<Publication[]> {
  if (!rows.length) return [];
  const targets = await s.driver.select<TargetRow>(
    `SELECT id, publication_id, platform, format, title, caption, scheduled_at, scheduled_tz, status, published_at, published_url
     FROM publication_targets WHERE deleted_at IS NULL AND publication_id IN (${rows.map(() => "?").join(",")})
     ORDER BY CASE platform WHEN 'youtube' THEN 1 WHEN 'tiktok' THEN 2 ELSE 3 END`,
    rows.map((r) => r.id),
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    caption: r.caption,
    filePath: r.file_path,
    contentItemId: r.content_item_id,
    contentTitle: r.content_title,
    carouselId: r.carousel_id,
    carouselTitle: r.carousel_title,
    targets: targets.filter((t) => t.publication_id === r.id).map(mapTarget),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function listPublications(s: Session): Promise<Publication[]> {
  const rows = await s.driver.select<PubRow>(`${SELECT} WHERE p.deleted_at IS NULL ORDER BY p.updated_at DESC`);
  return withTargets(s, rows);
}

export async function getPublication(s: Session, id: string): Promise<Publication | null> {
  const rows = await s.driver.select<PubRow>(`${SELECT} WHERE p.id = ? AND p.deleted_at IS NULL`, [id]);
  return (await withTargets(s, rows))[0] ?? null;
}

function cleanTitle(title: string): string {
  const t = title.replace(/\s+/g, " ").trim();
  if (!t) throw new ValidationError("Dê um nome à publicação.");
  return t.slice(0, 200);
}

function checkFormat(platform: Platform, format: string): string {
  if (!PLATFORMS.includes(platform)) throw new ValidationError("Plataforma inválida.");
  const ok = PLATFORM_FORMATS[platform].some((f) => f.id === format);
  return ok ? format : PLATFORM_FORMATS[platform][0]!.id;
}

function targetInsert(
  s: Session,
  pubId: string,
  platform: Platform,
  format: string,
  title: string,
  now: number,
  id = uuidv7(now),
  scheduledAt: number | null = null,
): Statement {
  return {
    sql: `INSERT INTO publication_targets (id, publication_id, platform, format, title, scheduled_at, scheduled_tz, status, created_at, updated_at, device_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      id,
      pubId,
      platform,
      checkFormat(platform, format),
      platform === "youtube" ? title.slice(0, 200) : "",
      scheduledAt,
      scheduledAt === null ? null : s.tz(),
      scheduledAt === null ? "draft" : "scheduled",
      now,
      now,
      s.deviceId,
    ],
  };
}

export interface NewPublication {
  title?: string;
  caption?: string;
  contentItemId?: string | null;
  carouselId?: string | null;
  targets?: { platform: Platform; format: string }[];
}

/**
 * A new publication. From a content it takes the title, description and
 * platforms; from a carousel, its title and platform (format "carousel").
 */
export async function createPublication(s: Session, input: NewPublication): Promise<string> {
  let title = input.title ?? "";
  let caption = input.caption ?? "";
  let targets = input.targets ?? [];
  if (input.contentItemId) {
    const c = await getContent(s, input.contentItemId);
    if (!c) throw new ValidationError("Conteúdo não encontrado.");
    title ||= c.title;
    caption ||= c.description;
    if (!targets.length) targets = c.platforms;
  }
  if (input.carouselId) {
    const k = await getCarousel(s, input.carouselId);
    if (!k) throw new ValidationError("Carrossel não encontrado.");
    title ||= k.title;
    if (!targets.length) targets = [{ platform: k.platform, format: "carousel" }];
  }
  const { id, statements } = publicationStatements(s, {
    title,
    caption,
    contentItemId: input.contentItemId ?? null,
    carouselId: input.carouselId ?? null,
    targets,
  });
  await s.driver.batch(statements);
  return id;
}

export interface PublicationDraft {
  title: string;
  caption: string;
  contentItemId?: string | null;
  carouselId?: string | null;
  filePath?: string | null;
  /** A target's own title (YouTube) and date; without them, the publication's title and no date. */
  targets: { platform: Platform; format: string; title?: string; scheduledAt?: number | null }[];
}

/** The writes of a new publication, for callers that add more to the same transaction. */
export function publicationStatements(s: Session, d: PublicationDraft): { id: string; statements: Statement[] } {
  const title = cleanTitle(d.title);
  const extra = new Map(d.targets.map((t) => [t.platform, t]));
  const cleaned = cleanPlatforms(d.targets.map((t) => ({ platform: t.platform, format: t.format })));
  const now = s.now();
  const id = uuidv7(now);
  return {
    id,
    statements: [
      {
        sql: `INSERT INTO publications (id, title, caption, file_path, content_item_id, carousel_id, created_at, updated_at, device_id)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [id, title, d.caption.slice(0, 10_000), d.filePath?.trim() || null, d.contentItemId ?? null, d.carouselId ?? null, now, now, s.deviceId],
      },
      ...cleaned.map((t, i) => {
        const x = extra.get(t.platform);
        const ownTitle = x?.title?.replace(/\s+/g, " ").trim();
        return targetInsert(s, id, t.platform, t.format, ownTitle || title, now, uuidv7(now + i + 1), x?.scheduledAt ?? null);
      }),
    ],
  };
}

function touch(s: Session, id: string, now: number): Statement {
  return { sql: "UPDATE publications SET updated_at = ?, version = version + 1, device_id = ? WHERE id = ?", params: [now, s.deviceId, id] };
}

export interface PublicationPatch {
  title?: string;
  caption?: string;
  filePath?: string | null;
}

export async function updatePublication(s: Session, id: string, patch: PublicationPatch): Promise<void> {
  const sets: string[] = [];
  const params: (string | null)[] = [];
  if (patch.title !== undefined) {
    sets.push("title = ?");
    params.push(cleanTitle(patch.title));
  }
  if (patch.caption !== undefined) {
    sets.push("caption = ?");
    params.push(patch.caption.slice(0, 10_000));
  }
  if (patch.filePath !== undefined) {
    sets.push("file_path = ?");
    params.push(patch.filePath);
  }
  if (!sets.length) return;
  const now = s.now();
  await s.driver.batch([
    { sql: `UPDATE publications SET ${sets.join(", ")}, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL`, params: [...params, now, s.deviceId, id] },
  ]);
}

export async function addTarget(s: Session, pubId: string, platform: Platform, format?: string): Promise<string> {
  const p = await getPublication(s, pubId);
  if (!p) throw new ValidationError("Publicação não encontrada.");
  if (p.targets.some((t) => t.platform === platform)) throw new ValidationError("Essa rede já está na publicação.");
  const now = s.now();
  const id = uuidv7(now);
  await s.driver.batch([targetInsert(s, pubId, platform, format ?? PLATFORM_FORMATS[platform][0]!.id, p.title, now, id), touch(s, pubId, now)]);
  return id;
}

export async function removeTarget(s: Session, pubId: string, targetId: string): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE publication_targets SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND publication_id = ? AND deleted_at IS NULL",
      params: [now, now, s.deviceId, targetId, pubId],
    },
    touch(s, pubId, now),
  ]);
}

export interface TargetPatch {
  format?: string;
  title?: string;
  caption?: string | null;
  /** Null clears the date (and a "scheduled" status goes back to draft). */
  scheduledAt?: number | null;
}

async function target(s: Session, pubId: string, targetId: string): Promise<Target> {
  const p = await getPublication(s, pubId);
  const t = p?.targets.find((x) => x.id === targetId);
  if (!t) throw new ValidationError("Destino não encontrado.");
  return t;
}

export async function updateTarget(s: Session, pubId: string, targetId: string, patch: TargetPatch): Promise<void> {
  const t = await target(s, pubId, targetId);
  const sets: string[] = [];
  const params: (string | number | null)[] = [];
  if (patch.format !== undefined) {
    sets.push("format = ?");
    params.push(checkFormat(t.platform, patch.format));
  }
  if (patch.title !== undefined) {
    sets.push("title = ?");
    params.push(patch.title.slice(0, 200));
  }
  if (patch.caption !== undefined) {
    sets.push("caption = ?");
    params.push(patch.caption === null ? null : patch.caption.slice(0, 10_000));
  }
  if (patch.scheduledAt !== undefined) {
    sets.push("scheduled_at = ?", "scheduled_tz = ?");
    params.push(patch.scheduledAt, patch.scheduledAt === null ? null : s.tz());
    if (patch.scheduledAt === null && t.status === "scheduled") sets.push("status = 'draft'");
    if (patch.scheduledAt !== null && t.status === "draft") sets.push("status = 'scheduled'");
  }
  if (!sets.length) return;
  const now = s.now();
  await s.driver.batch([
    {
      sql: `UPDATE publication_targets SET ${sets.join(", ")}, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL`,
      params: [...params, now, s.deviceId, targetId],
    },
    touch(s, pubId, now),
  ]);
}

/** Moves one destination along: the others are never touched. */
export async function setTargetStatus(
  s: Session,
  pubId: string,
  targetId: string,
  status: TargetStatus,
  opts: { url?: string } = {},
): Promise<void> {
  const t = await target(s, pubId, targetId);
  if (!TARGET_STATUSES.includes(status)) throw new ValidationError("Status inválido.");
  if (status === "scheduled" && t.scheduledAt == null) throw new ValidationError("Escolha uma data para agendar.");
  const url = (opts.url ?? "").trim();
  if (url && !/^https:\/\/\S+$/i.test(url)) throw new ValidationError("Cole o link completo da publicação, começando com https://");
  const now = s.now();
  await s.driver.batch([
    {
      sql: `UPDATE publication_targets SET status = ?, published_at = ?, published_url = ?, updated_at = ?, version = version + 1, device_id = ?
            WHERE id = ? AND deleted_at IS NULL`,
      params: [status, status === "published" ? (t.publishedAt ?? now) : null, status === "published" ? url || t.publishedUrl : "", now, s.deviceId, targetId],
    },
    touch(s, pubId, now),
  ]);
}

export async function removePublication(s: Session, id: string): Promise<number> {
  const now = s.now();
  await s.driver.batch([
    { sql: "UPDATE publications SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL", params: [now, now, s.deviceId, id] },
  ]);
  return now;
}

export async function restorePublication(s: Session, id: string, deletedAt: number): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    { sql: "UPDATE publications SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at = ?", params: [now, s.deviceId, id, deletedAt] },
  ]);
}

/** The text this destination will use. */
export function captionFor(p: Publication, t: Target): string {
  return t.caption ?? p.caption;
}

/**
 * The pieces a person copies one at a time into each network's own app while
 * direct sending is off: the title (YouTube's own, else the publication's), the
 * description without its hashtags, and the hashtags on one line, each once.
 */
export function copyParts(p: Publication, t: Target): { title: string; description: string; hashtags: string } {
  const text = captionFor(p, t);
  const tags = [...new Set(hashtags(text))];
  const description = text
    .replace(/(^|[^\p{L}\p{N}_&])#[\p{L}\p{N}_]+/gu, "$1")
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/u, "").replace(/[ \t]{2,}/gu, " "))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const title = (t.platform === "youtube" ? t.title : "") || p.title;
  return { title: title.trim(), description, hashtags: tags.join(" ") };
}

export type TargetIssue = { level: "error" | "warning"; text: string; source?: string };

export const VIDEO_EXT = ["mp4", "mov", "webm", "m4v", "avi", "mkv", "mpeg", "mpg", "wmv", "flv", "3gp"];
const IMAGE_EXT = ["jpg", "jpeg", "png", "webp", "heic"];

function ext(path: string | null): string {
  return path ? (/\.([a-z0-9]+)$/i.exec(path)?.[1] ?? "").toLowerCase() : "";
}

/** What a destination needs before it can be finished (errors) and what is worth a look (warnings). */
export function checkTarget(p: Publication, t: Target, now = Date.now()): TargetIssue[] {
  const issues: TargetIssue[] = [];
  const text = captionFor(p, t);
  const tags = hashtags(`${t.platform === "youtube" ? t.title : ""}\n${text}`).length;

  if (t.platform === "youtube") {
    const title = t.title.trim();
    if (!title) issues.push({ level: "error", text: "O YouTube exige um título." });
    if (charCount(title) > LIMITS.youtube.titleMax)
      issues.push({ level: "error", text: `Título com ${charCount(title)} caracteres; o limite é ${LIMITS.youtube.titleMax}.`, source: REFERENCES.ytTitle });
    if (/[<>]/.test(title)) issues.push({ level: "error", text: "O título não pode ter < nem >.", source: REFERENCES.ytTitle });
    if (utf8Bytes(text) > LIMITS.youtube.descriptionMaxBytes)
      issues.push({ level: "error", text: `Descrição com ${utf8Bytes(text)} bytes; o limite é ${LIMITS.youtube.descriptionMaxBytes}.`, source: REFERENCES.ytDescription });
    if (tags > LIMITS.youtube.hashtagsIgnoredAbove)
      issues.push({ level: "error", text: `${tags} hashtags: acima de ${LIMITS.youtube.hashtagsIgnoredAbove}, o YouTube ignora todas.`, source: REFERENCES.ytHashtags });
  }
  if (t.platform === "instagram") {
    if (charCount(text) > LIMITS.instagram.captionMax)
      issues.push({ level: "error", text: `Legenda com ${charCount(text)} caracteres; o limite é ${LIMITS.instagram.captionMax}.`, source: REFERENCES.igCaption });
    if (tags > LIMITS.instagram.hashtagsMax)
      issues.push({ level: "error", text: `${tags} hashtags; o Instagram aceita até ${LIMITS.instagram.hashtagsMax}.`, source: REFERENCES.igHashtags });
  }
  if (t.platform === "tiktok") {
    const n = charCount(text);
    if (n > LIMITS.tiktok.captionMax) issues.push({ level: "error", text: `Legenda com ${n} caracteres; o limite é ${LIMITS.tiktok.captionMax}.`, source: REFERENCES.ttCaption });
    else if (n > LIMITS.tiktok.captionCommon) issues.push({ level: "warning", text: `Legenda com ${n} caracteres; algumas versões do app cortam em ${LIMITS.tiktok.captionCommon}.`, source: REFERENCES.ttCaption });
  }

  // What goes up with it.
  const e = ext(p.filePath);
  if (t.format === "carousel") {
    if (!p.carouselId && !p.filePath) issues.push({ level: "error", text: "Ligue um carrossel do Carousel Studio ou escolha as imagens." });
  } else if (t.format === "live") {
    // A live has no file to send.
  } else if (!p.filePath) {
    issues.push({ level: "error", text: t.format === "post" || t.format === "story" ? "Escolha a imagem ou o vídeo." : "Escolha o arquivo do vídeo." });
  } else {
    const needsVideo = ["video", "short", "reel"].includes(t.format);
    if (needsVideo && !VIDEO_EXT.includes(e)) issues.push({ level: "error", text: `${t.format === "reel" ? "Um Reel" : "Este formato"} precisa de um vídeo; o arquivo é .${e || "sem extensão"}.` });
    if (!needsVideo && !VIDEO_EXT.includes(e) && !IMAGE_EXT.includes(e)) issues.push({ level: "error", text: `O arquivo .${e || "sem extensão"} não é imagem nem vídeo.` });
  }

  if (!text.trim() && t.platform !== "youtube") issues.push({ level: "warning", text: "Sem legenda." });
  if (t.status === "scheduled" && t.scheduledAt != null && t.scheduledAt < now - 60_000)
    issues.push({ level: "warning", text: "A data agendada já passou." });
  return issues;
}

/** The overall state, for lists: how many destinations are done. */
export function progress(p: Publication): { done: number; total: number } {
  const live = p.targets.filter((t) => t.status !== "skipped");
  return { done: live.filter((t) => t.status === "published").length, total: live.length };
}
