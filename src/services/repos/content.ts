import { uuidv7 } from "@/lib/ids";
import { likePattern } from "@/lib/sql";
import { localDate, parseLocalDate } from "@/lib/time";
import { wallTimeToUtc, zonedDate, zonedMinutes } from "@/lib/zoned";
import { fold } from "../db/fold";
import type { SqlValue, Statement } from "../db/types";
import { ValidationError, type Session } from "../session";

// ─── Vocabulary (spec §7, §8) ───────────────────────────────────────────────

/** Production Board columns, in order. */
export const STAGES = ["backlog", "approved", "scripting", "recording", "editing", "review", "ready", "published"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABEL: Record<Stage, string> = {
  backlog: "Backlog",
  approved: "Ideias aprovadas",
  scripting: "Roteirização",
  recording: "Gravação",
  editing: "Edição",
  review: "Revisão",
  ready: "Pronto para publicar",
  published: "Publicado",
};

/** What each stage means, in plain words (column tooltips and empty columns). */
export const STAGE_HINT: Record<Stage, string> = {
  backlog: "Ideias de vídeo que ainda vão ser avaliadas.",
  approved: "Ideias que você decidiu fazer.",
  scripting: "Escrevendo o roteiro ou o que vai falar.",
  recording: "Prontas para gravar ou sendo gravadas.",
  editing: "Gravadas, em edição.",
  review: "Editadas; falta conferir antes de publicar.",
  ready: "Tudo pronto, esperando o dia de publicar.",
  published: "Já foram ao ar.",
};

/** Calendar status. Derived from the stage (and the schedule) — see ADR 0003. */
export const CONTENT_STATUSES = [
  "idea",
  "planned",
  "in_production",
  "in_review",
  "scheduled",
  "published",
  "cancelled",
] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export const CONTENT_STATUS_LABEL: Record<ContentStatus, string> = {
  idea: "Ideia",
  planned: "Planejado",
  in_production: "Em produção",
  in_review: "Em revisão",
  scheduled: "Agendado",
  published: "Publicado",
  cancelled: "Cancelado",
};

export const PRIORITIES = ["none", "low", "medium", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PRIORITY_LABEL: Record<Priority, string> = {
  none: "Sem prioridade",
  low: "Baixa",
  medium: "Média",
  high: "Alta",
  urgent: "Urgente",
};

export const PLATFORMS = ["youtube", "tiktok", "instagram"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_LABEL: Record<Platform, string> = {
  youtube: "YouTube",
  tiktok: "TikTok",
  instagram: "Instagram",
};

export const PLATFORM_FORMATS: Record<Platform, { id: string; label: string }[]> = {
  youtube: [
    { id: "video", label: "Vídeo" },
    { id: "short", label: "Short" },
    { id: "live", label: "Live" },
  ],
  tiktok: [
    { id: "video", label: "Vídeo" },
    { id: "carousel", label: "Carrossel" },
  ],
  instagram: [
    { id: "reel", label: "Reel" },
    { id: "post", label: "Post" },
    { id: "carousel", label: "Carrossel" },
    { id: "story", label: "Story" },
  ],
};

export function formatLabel(platform: Platform, format: string): string {
  return PLATFORM_FORMATS[platform].find((f) => f.id === format)?.label ?? format;
}

const PRODUCTION_STAGES: readonly Stage[] = ["scripting", "recording", "editing"];

/**
 * Calendar status for a board stage. Cancelled is the only status that is not
 * derived: it is a flag kept on top of the stage, so un-cancelling returns the
 * card to where it was.
 */
export function deriveStatus(stage: Stage, scheduled: boolean): Exclude<ContentStatus, "cancelled"> {
  switch (stage) {
    case "backlog":
      return "idea";
    case "approved":
      return "planned";
    case "scripting":
    case "recording":
    case "editing":
      return "in_production";
    case "review":
      return "in_review";
    case "ready":
      return scheduled ? "scheduled" : "planned";
    case "published":
      return "published";
  }
}

/** Stage to move to when the person picks a status (the calendar's way in). */
export function stageForStatus(status: Exclude<ContentStatus, "cancelled">, current: Stage): Stage {
  switch (status) {
    case "idea":
      return "backlog";
    case "planned":
      return current === "approved" || current === "ready" ? current : "approved";
    case "in_production":
      return PRODUCTION_STAGES.includes(current) ? current : "scripting";
    case "in_review":
      return "review";
    case "scheduled":
      return "ready";
    case "published":
      return "published";
  }
}

// ─── Model ──────────────────────────────────────────────────────────────────

/** A day, optionally with a time (minutes since midnight). */
export interface Schedule {
  date: string;
  minutes: number | null;
}

export interface ContentPlatform {
  platform: Platform;
  format: string;
}

export interface ContentItem {
  id: string;
  title: string;
  description: string;
  notes: string;
  /** The script ("roteiro"), read by Creator Preflight. */
  script: string;
  /** Expected length in seconds, when the creator knows it. */
  durationSeconds: number | null;
  status: ContentStatus;
  stage: Stage;
  priority: Priority;
  boardPosition: number;
  /** In the viewer's zone; all-day items keep the day they were planned for. */
  schedule: Schedule | null;
  scheduledAt: number | null;
  /** Due day (YYYY-MM-DD). */
  due: string | null;
  publishedAt: number | null;
  filePath: string | null;
  ideaId: string | null;
  seriesId: string | null;
  seriesName: string | null;
  seriesPosition: number | null;
  /** Latest Creator Preflight approval of this card, if any. */
  preflightApprovedAt: number | null;
  platforms: ContentPlatform[];
  tasksTotal: number;
  tasksDone: number;
  createdAt: number;
  updatedAt: number;
}

interface ContentRow {
  id: string;
  title: string;
  description: string;
  notes: string;
  script: string;
  duration_seconds: number | null;
  status: ContentStatus;
  stage: Stage;
  priority: Priority;
  board_position: number;
  scheduled_at: number | null;
  scheduled_tz: string | null;
  scheduled_all_day: number;
  due_at: number | null;
  published_at: number | null;
  file_path: string | null;
  idea_id: string | null;
  series_id: string | null;
  series_name: string | null;
  series_position: number | null;
  preflight_approved_at: number | null;
  platform_list: string | null;
  tasks_total: number;
  tasks_done: number;
  created_at: number;
  updated_at: number;
}

const SELECT_CONTENT = `
  SELECT c.id, c.title, c.description, c.notes, c.script, c.duration_seconds, c.status, c.stage, c.priority, c.board_position,
         c.scheduled_at, c.scheduled_tz, c.scheduled_all_day, c.due_at, c.published_at, c.file_path,
         c.idea_id, c.series_id, s.name AS series_name, c.series_position, c.created_at, c.updated_at,
         (SELECT MAX(r.approved_at) FROM preflight_reviews r
            WHERE r.subject_type = 'content' AND r.subject_id = c.id AND r.deleted_at IS NULL) AS preflight_approved_at,
         (SELECT group_concat(platform || ':' || format, ',') FROM (
            SELECT platform, format FROM content_platforms
            WHERE content_item_id = c.id AND deleted_at IS NULL
            ORDER BY CASE platform WHEN 'youtube' THEN 0 WHEN 'tiktok' THEN 1 ELSE 2 END)) AS platform_list,
         (SELECT COUNT(*) FROM tasks t WHERE t.content_item_id = c.id AND t.deleted_at IS NULL) AS tasks_total,
         (SELECT COUNT(*) FROM tasks t WHERE t.content_item_id = c.id AND t.deleted_at IS NULL AND t.is_done = 1) AS tasks_done
  FROM content_items c
  LEFT JOIN series s ON s.id = c.series_id AND s.deleted_at IS NULL`;

function scheduleOf(r: Pick<ContentRow, "scheduled_at" | "scheduled_tz" | "scheduled_all_day">, tz: string): Schedule | null {
  if (r.scheduled_at == null) return null;
  if (r.scheduled_all_day === 1) {
    // The day the person picked, in the zone they picked it in.
    return { date: zonedDate(r.scheduled_at, r.scheduled_tz ?? tz), minutes: null };
  }
  return { date: zonedDate(r.scheduled_at, tz), minutes: zonedMinutes(r.scheduled_at, tz) };
}

function mapContent(r: ContentRow, tz: string): ContentItem {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    notes: r.notes,
    script: r.script,
    durationSeconds: r.duration_seconds,
    status: r.status,
    stage: r.stage,
    priority: r.priority,
    boardPosition: r.board_position,
    schedule: scheduleOf(r, tz),
    scheduledAt: r.scheduled_at,
    due: r.due_at == null ? null : localDate(r.due_at),
    publishedAt: r.published_at,
    filePath: r.file_path,
    ideaId: r.idea_id,
    seriesId: r.series_id,
    seriesName: r.series_name,
    seriesPosition: r.series_position,
    preflightApprovedAt: r.preflight_approved_at,
    platforms: r.platform_list
      ? r.platform_list.split(",").map((p) => {
          const [platform, format] = p.split(":");
          return { platform: platform as Platform, format: format ?? "" };
        })
      : [],
    tasksTotal: r.tasks_total,
    tasksDone: r.tasks_done,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/** Day on which the item sits in the calendar: published day, else planned day. */
export function calendarDate(item: ContentItem): string | null {
  if (item.publishedAt != null) return localDate(item.publishedAt);
  return item.schedule?.date ?? null;
}

/** Minutes of the day for the calendar's time grid; null = all day. */
export function calendarMinutes(item: ContentItem): number | null {
  if (item.publishedAt != null) return null;
  return item.schedule?.minutes ?? null;
}

export function isOverdue(item: ContentItem, today: string): boolean {
  return !!item.due && item.due < today && item.stage !== "published" && item.status !== "cancelled";
}

// ─── Queries ────────────────────────────────────────────────────────────────

export interface ContentFilter {
  platform?: Platform;
  search?: string;
  includeCancelled?: boolean;
}

function filterSql(f: ContentFilter, where: string[], params: SqlValue[]) {
  where.push("c.deleted_at IS NULL");
  if (!f.includeCancelled) where.push("c.status <> 'cancelled'");
  if (f.platform) {
    where.push(
      "EXISTS (SELECT 1 FROM content_platforms p WHERE p.content_item_id = c.id AND p.deleted_at IS NULL AND p.platform = ?)",
    );
    params.push(f.platform);
  }
  const term = f.search?.trim();
  if (term) {
    const p = likePattern(fold(term));
    where.push(
      `(fold(c.title) LIKE ? ESCAPE '\\' OR fold(c.description) LIKE ? ESCAPE '\\' OR fold(c.notes) LIKE ? ESCAPE '\\' OR fold(c.script) LIKE ? ESCAPE '\\')`,
    );
    params.push(p, p, p, p);
  }
}

/** Every card of the board, in column order. */
export async function listBoard(s: Session, f: ContentFilter = {}): Promise<ContentItem[]> {
  const where: string[] = [];
  const params: SqlValue[] = [];
  filterSql(f, where, params);
  const rows = await s.driver.select<ContentRow>(
    `${SELECT_CONTENT} WHERE ${where.join(" AND ")} ORDER BY c.board_position, c.created_at`,
    params,
  );
  const tz = s.tz();
  return rows.map((r) => mapContent(r, tz));
}

/** Items whose calendar day falls in [from, to] (inclusive local days). */
export async function listCalendar(s: Session, from: string, to: string, f: ContentFilter = {}): Promise<ContentItem[]> {
  const tz = s.tz();
  // Generous instant window (zones span ±14h), then exact filtering by day.
  const lo = wallTimeToUtc(from, 0, tz) - 36 * 3_600_000;
  const hi = wallTimeToUtc(to, 24 * 60 - 1, tz) + 36 * 3_600_000;
  const where: string[] = [];
  const params: SqlValue[] = [];
  filterSql({ ...f, includeCancelled: f.includeCancelled ?? true }, where, params);
  where.push("COALESCE(c.published_at, c.scheduled_at) BETWEEN ? AND ?");
  params.push(lo, hi);
  const rows = await s.driver.select<ContentRow>(`${SELECT_CONTENT} WHERE ${where.join(" AND ")}`, params);
  return rows
    .map((r) => mapContent(r, tz))
    .filter((c) => {
      const d = calendarDate(c);
      return d !== null && d >= from && d <= to;
    })
    .sort(byCalendarOrder);
}

export function byCalendarOrder(a: ContentItem, b: ContentItem): number {
  const da = calendarDate(a) ?? "";
  const db = calendarDate(b) ?? "";
  if (da !== db) return da < db ? -1 : 1;
  const ma = calendarMinutes(a) ?? -1;
  const mb = calendarMinutes(b) ?? -1;
  if (ma !== mb) return ma - mb;
  return a.title.localeCompare(b.title, "pt-BR");
}

/** Open work without a date: candidates to drag onto the calendar. */
export async function listUnscheduled(s: Session, f: ContentFilter = {}): Promise<ContentItem[]> {
  const where: string[] = [];
  const params: SqlValue[] = [];
  filterSql({ ...f, includeCancelled: false }, where, params);
  where.push("c.scheduled_at IS NULL AND c.published_at IS NULL");
  const rows = await s.driver.select<ContentRow>(
    `${SELECT_CONTENT} WHERE ${where.join(" AND ")}
     ORDER BY CASE c.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END,
              c.updated_at DESC`,
    params,
  );
  const tz = s.tz();
  return rows.map((r) => mapContent(r, tz));
}

/** Agenda: upcoming items from `from` on, or past ones before it (newest first). */
export async function listAgenda(
  s: Session,
  from: string,
  direction: "upcoming" | "past",
  f: ContentFilter = {},
  limit = 200,
): Promise<ContentItem[]> {
  const tz = s.tz();
  const edge = wallTimeToUtc(from, 0, tz);
  const where: string[] = [];
  const params: SqlValue[] = [];
  filterSql({ ...f, includeCancelled: f.includeCancelled ?? true }, where, params);
  where.push(
    direction === "upcoming"
      ? "COALESCE(c.published_at, c.scheduled_at) >= ?"
      : "COALESCE(c.published_at, c.scheduled_at) < ?",
  );
  // ±36h margin for all-day rows planned in another zone; exact day filter below.
  params.push(direction === "upcoming" ? edge - 36 * 3_600_000 : edge + 36 * 3_600_000);
  const rows = await s.driver.select<ContentRow>(
    `${SELECT_CONTENT} WHERE ${where.join(" AND ")}
     ORDER BY COALESCE(c.published_at, c.scheduled_at) ${direction === "upcoming" ? "ASC" : "DESC"} LIMIT ?`,
    [...params, limit],
  );
  const items = rows
    .map((r) => mapContent(r, tz))
    .filter((c) => {
      const d = calendarDate(c)!;
      return direction === "upcoming" ? d >= from : d < from;
    })
    .sort(byCalendarOrder);
  return direction === "past" ? items.reverse() : items;
}

export async function getContent(s: Session, id: string): Promise<ContentItem | null> {
  const rows = await s.driver.select<ContentRow>(`${SELECT_CONTENT} WHERE c.id = ? AND c.deleted_at IS NULL`, [id]);
  return rows[0] ? mapContent(rows[0], s.tz()) : null;
}

export interface ContentTask {
  id: string;
  title: string;
  done: boolean;
  position: number;
}

export async function listTasks(s: Session, contentId: string): Promise<ContentTask[]> {
  const rows = await s.driver.select<{ id: string; title: string; is_done: number; position: number }>(
    `SELECT id, title, is_done, position FROM tasks
     WHERE content_item_id = ? AND deleted_at IS NULL ORDER BY position, created_at`,
    [contentId],
  );
  return rows.map((r) => ({ id: r.id, title: r.title, done: r.is_done === 1, position: r.position }));
}

export type HistoryField =
  | "created"
  | "title"
  | "stage"
  | "status"
  | "priority"
  | "schedule"
  | "due"
  | "published"
  | "platforms"
  | "file"
  | "series"
  | "task_added"
  | "task_done"
  | "task_reopened"
  | "task_removed"
  | "restored";

export interface HistoryEntry {
  id: string;
  field: HistoryField;
  oldValue: string | null;
  newValue: string | null;
  at: number;
}

export async function listHistory(s: Session, contentId: string): Promise<HistoryEntry[]> {
  const rows = await s.driver.select<{ id: string; field: HistoryField; old_value: string | null; new_value: string | null; created_at: number }>(
    `SELECT id, field, old_value, new_value, created_at FROM content_history
     WHERE content_item_id = ? AND deleted_at IS NULL ORDER BY created_at DESC, rowid DESC`,
    [contentId],
  );
  return rows.map((r) => ({ id: r.id, field: r.field, oldValue: r.old_value, newValue: r.new_value, at: r.created_at }));
}

export async function searchContent(s: Session, term: string, limit = 30): Promise<ContentItem[]> {
  const where: string[] = [];
  const params: SqlValue[] = [];
  filterSql({ search: term, includeCancelled: true }, where, params);
  const rows = await s.driver.select<ContentRow>(
    `${SELECT_CONTENT} WHERE ${where.join(" AND ")} ORDER BY c.updated_at DESC LIMIT ?`,
    [...params, limit],
  );
  const tz = s.tz();
  return rows.map((r) => mapContent(r, tz));
}

// ─── Statement helpers ──────────────────────────────────────────────────────

function cleanTitle(title: string): string {
  const t = title.replace(/\s+/g, " ").trim();
  if (!t) throw new ValidationError("O conteúdo precisa de um título.");
  if (t.length > 200) throw new ValidationError("Use um título com até 200 caracteres.");
  return t;
}

function isDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = parseLocalDate(v);
  return localDate(d) === v;
}

export function history(s: Session, contentId: string, field: HistoryField, oldValue: string | null, newValue: string | null, now: number): Statement {
  return {
    sql: `INSERT INTO content_history (id, content_item_id, field, old_value, new_value, created_at, updated_at, device_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [uuidv7(now), contentId, field, oldValue, newValue, now, now, s.deviceId],
  };
}

function bump(s: Session, contentId: string, now: number): Statement {
  return {
    sql: "UPDATE content_items SET updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
    params: [now, s.deviceId, contentId],
  };
}

/** "Em produção" counts once per content per day: real work, not drag noise. */
function productionActivity(s: Session, contentId: string, title: string, now: number): Statement {
  const day = localDate(now);
  return {
    sql: `INSERT INTO activities (id, type, occurred_at, local_date, entity_type, entity_id, title, note,
            created_at, updated_at, device_id)
          SELECT ?, 'content_in_production', ?, ?, 'content', ?, ?, '', ?, ?, ?
          WHERE NOT EXISTS (SELECT 1 FROM activities WHERE entity_type = 'content' AND entity_id = ?
                            AND type = 'content_in_production' AND local_date = ? AND deleted_at IS NULL)`,
    params: [uuidv7(now), now, day, contentId, title, now, now, s.deviceId, contentId, day],
  };
}

function publishedActivity(s: Session, contentId: string, title: string, at: number): Statement {
  const now = s.now();
  return {
    sql: `INSERT INTO activities (id, type, occurred_at, local_date, entity_type, entity_id, title, note,
            created_at, updated_at, device_id)
          SELECT ?, 'content_published', ?, ?, 'content', ?, ?, '', ?, ?, ?
          WHERE NOT EXISTS (SELECT 1 FROM activities WHERE entity_type = 'content' AND entity_id = ?
                            AND type = 'content_published' AND deleted_at IS NULL)`,
    params: [uuidv7(now), at, localDate(at), contentId, title, now, now, s.deviceId, contentId],
  };
}

function retractPublished(s: Session, contentId: string, now: number): Statement {
  return {
    sql: `UPDATE activities SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ?
          WHERE entity_type = 'content' AND entity_id = ? AND type = 'content_published' AND deleted_at IS NULL`,
    params: [now, now, s.deviceId, contentId],
  };
}

function scheduleValue(sc: Schedule | null): string | null {
  if (!sc) return null;
  if (sc.minutes == null) return sc.date;
  const h = String(Math.floor(sc.minutes / 60)).padStart(2, "0");
  const m = String(sc.minutes % 60).padStart(2, "0");
  return `${sc.date} ${h}:${m}`;
}

function scheduleColumns(s: Session, sc: Schedule | null): [number | null, string | null, number] {
  if (!sc) return [null, null, 0];
  if (!isDate(sc.date)) throw new ValidationError("Data inválida.");
  if (sc.minutes != null && (!Number.isInteger(sc.minutes) || sc.minutes < 0 || sc.minutes >= 24 * 60)) {
    throw new ValidationError("Horário inválido.");
  }
  const tz = s.tz();
  return [wallTimeToUtc(sc.date, sc.minutes ?? 0, tz), tz, sc.minutes == null ? 1 : 0];
}

/** Due days are stored at local noon: stable across DST and small zone changes. */
function dueColumn(due: string | null): number | null {
  if (due == null) return null;
  if (!isDate(due)) throw new ValidationError("Prazo inválido.");
  const d = parseLocalDate(due);
  d.setHours(12);
  return d.getTime();
}

function platformsValue(list: ContentPlatform[]): string {
  return list.map((p) => `${p.platform}:${p.format}`).join(",");
}

export function cleanPlatforms(list: ContentPlatform[]): ContentPlatform[] {
  const out = new Map<Platform, ContentPlatform>();
  for (const p of list) {
    if (!PLATFORMS.includes(p.platform)) throw new ValidationError("Plataforma inválida.");
    const formats = PLATFORM_FORMATS[p.platform];
    const format = formats.some((f) => f.id === p.format) ? p.format : formats[0]!.id;
    out.set(p.platform, { platform: p.platform, format });
  }
  return PLATFORMS.filter((p) => out.has(p)).map((p) => out.get(p)!);
}

export async function positionAtEnd(s: Session, stage: Stage): Promise<number> {
  const [row] = await s.driver.select<{ p: number | null }>(
    "SELECT MAX(board_position) AS p FROM content_items WHERE stage = ? AND deleted_at IS NULL",
    [stage],
  );
  return (row?.p ?? 0) + 1024;
}

/** Position after the last episode of a series. */
export async function seriesPositionAtEnd(s: Session, seriesId: string): Promise<number> {
  const [row] = await s.driver.select<{ p: number | null }>(
    "SELECT MAX(series_position) AS p FROM content_items WHERE series_id = ? AND deleted_at IS NULL",
    [seriesId],
  );
  return (row?.p ?? 0) + 1024;
}

// ─── Commands ───────────────────────────────────────────────────────────────

export interface NewContent {
  title: string;
  description?: string;
  stage?: Stage;
  priority?: Priority;
  platforms?: ContentPlatform[];
  schedule?: Schedule | null;
  due?: string | null;
  seriesId?: string | null;
  /** From a template: starting notes, script skeleton, length and checklist. */
  notes?: string;
  script?: string;
  durationSeconds?: number | null;
  tasks?: string[];
  /** The template it came from; its use count goes up in the same write. */
  templateId?: string;
  /** The finished file (Quick creation), only its path. */
  filePath?: string | null;
}

export async function createContent(s: Session, input: NewContent): Promise<string> {
  const { id, statements } = await contentStatements(s, input);
  await s.driver.batch(statements);
  return id;
}

/** The writes of a new content, for callers that add more to the same transaction. */
export async function contentStatements(s: Session, input: NewContent): Promise<{ id: string; statements: Statement[] }> {
  const title = cleanTitle(input.title);
  const stage = input.stage ?? "backlog";
  if (!STAGES.includes(stage)) throw new ValidationError("Etapa inválida.");
  const priority = input.priority ?? "none";
  if (!PRIORITIES.includes(priority)) throw new ValidationError("Prioridade inválida.");
  const [scheduledAt, scheduledTz, allDay] = scheduleColumns(s, input.schedule ?? null);
  const now = s.now();
  const id = uuidv7(now);
  const publishedAt = stage === "published" ? now : null;
  const status = deriveStatus(stage, scheduledAt != null);
  const position = await positionAtEnd(s, stage);
  const platforms = cleanPlatforms(input.platforms ?? []);
  const seriesPosition = input.seriesId ? await seriesPositionAtEnd(s, input.seriesId) : null;

  const statements: Statement[] = [
    {
      sql: `INSERT INTO content_items (id, title, description, notes, script, duration_seconds, status, stage, priority, board_position,
              scheduled_at, scheduled_tz, scheduled_all_day, due_at, published_at, series_id, series_position, file_path,
              created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        id,
        title,
        input.description?.trim() ?? "",
        input.notes ?? "",
        input.script ?? "",
        input.durationSeconds ?? null,
        status,
        stage,
        priority,
        position,
        scheduledAt,
        scheduledTz,
        allDay,
        dueColumn(input.due ?? null),
        publishedAt,
        input.seriesId ?? null,
        seriesPosition,
        input.filePath?.trim() || null,
        now,
        now,
        s.deviceId,
      ],
    },
    ...platforms.map((p) => ({
      sql: `INSERT INTO content_platforms (id, content_item_id, platform, format, created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      params: [uuidv7(now), id, p.platform, p.format, now, now, s.deviceId],
    })),
    history(s, id, "created", null, stage, now),
    ...(input.tasks ?? [])
      .map((t) => t.replace(/\s+/g, " ").trim().slice(0, 200))
      .filter(Boolean)
      .map((t, i) => ({
        sql: `INSERT INTO tasks (id, content_item_id, title, position, created_at, updated_at, device_id)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        params: [uuidv7(now), id, t, i + 1, now, now, s.deviceId],
      })),
  ];
  if (input.templateId) {
    statements.push({
      sql: "UPDATE content_templates SET used_count = used_count + 1 WHERE id = ? AND deleted_at IS NULL",
      params: [input.templateId],
    });
  }
  if (PRODUCTION_STAGES.includes(stage)) statements.push(productionActivity(s, id, title, now));
  if (publishedAt != null) statements.push(publishedActivity(s, id, title, publishedAt));
  return { id, statements };
}

async function current(s: Session, id: string): Promise<ContentItem> {
  const item = await getContent(s, id);
  if (!item) throw new ValidationError("Este conteúdo não existe mais.");
  return item;
}

export interface ContentPatch {
  title?: string;
  description?: string;
  notes?: string;
  script?: string;
  durationSeconds?: number | null;
  priority?: Priority;
  due?: string | null;
  filePath?: string | null;
  seriesId?: string | null;
}

export async function updateContent(s: Session, id: string, patch: ContentPatch): Promise<void> {
  const item = await current(s, id);
  const now = s.now();
  const sets: string[] = [];
  const params: SqlValue[] = [];
  const log: Statement[] = [];

  if (patch.title !== undefined) {
    const title = cleanTitle(patch.title);
    if (title !== item.title) {
      sets.push("title = ?");
      params.push(title);
      log.push(history(s, id, "title", item.title, title, now));
    }
  }
  if (patch.description !== undefined && patch.description !== item.description) {
    sets.push("description = ?");
    params.push(patch.description);
  }
  if (patch.notes !== undefined && patch.notes !== item.notes) {
    sets.push("notes = ?");
    params.push(patch.notes);
  }
  if (patch.script !== undefined && patch.script !== item.script) {
    if (patch.script.length > 100_000) throw new ValidationError("O roteiro passou de 100 mil caracteres.");
    sets.push("script = ?");
    params.push(patch.script);
  }
  if (patch.durationSeconds !== undefined && patch.durationSeconds !== item.durationSeconds) {
    const d = patch.durationSeconds;
    if (d != null && (!Number.isInteger(d) || d < 1 || d > 86_400)) {
      throw new ValidationError("A duração deve ficar entre 1 segundo e 24 horas.");
    }
    sets.push("duration_seconds = ?");
    params.push(d);
  }
  if (patch.priority !== undefined && patch.priority !== item.priority) {
    if (!PRIORITIES.includes(patch.priority)) throw new ValidationError("Prioridade inválida.");
    sets.push("priority = ?");
    params.push(patch.priority);
    log.push(history(s, id, "priority", item.priority, patch.priority, now));
  }
  if (patch.due !== undefined && patch.due !== item.due) {
    sets.push("due_at = ?");
    params.push(dueColumn(patch.due));
    log.push(history(s, id, "due", item.due, patch.due, now));
  }
  if (patch.filePath !== undefined && patch.filePath !== item.filePath) {
    const path = patch.filePath?.trim() || null;
    sets.push("file_path = ?");
    params.push(path);
    log.push(history(s, id, "file", item.filePath, path, now));
  }
  if (patch.seriesId !== undefined && patch.seriesId !== item.seriesId) {
    let name: string | null = null;
    if (patch.seriesId) {
      const [row] = await s.driver.select<{ name: string }>("SELECT name FROM series WHERE id = ? AND deleted_at IS NULL", [patch.seriesId]);
      if (!row) throw new ValidationError("Esta série não existe mais.");
      name = row.name;
    }
    sets.push("series_id = ?", "series_position = ?");
    params.push(patch.seriesId, patch.seriesId ? await seriesPositionAtEnd(s, patch.seriesId) : null);
    log.push(history(s, id, "series", item.seriesName, name, now));
  }
  if (sets.length === 0) return;
  await s.driver.batch([
    {
      sql: `UPDATE content_items SET ${sets.join(", ")}, updated_at = ?, version = version + 1, device_id = ?
            WHERE id = ? AND deleted_at IS NULL`,
      params: [...params, now, s.deviceId, id],
    },
    ...log,
  ]);
}

/**
 * Statements for a stage change: derived status, publication date, history and
 * the heatmap activities. Shared by the board (drag) and the status picker.
 */
function stageChange(
  s: Session,
  item: ContentItem,
  stage: Stage,
  now: number,
  extra: { position?: number; cancelled?: boolean } = {},
): Statement[] {
  const cancelled = extra.cancelled ?? item.status === "cancelled";
  const status: ContentStatus = cancelled ? "cancelled" : deriveStatus(stage, item.scheduledAt != null);
  const out: Statement[] = [];
  let publishedAt = item.publishedAt;
  if (stage === "published" && item.stage !== "published") publishedAt = publishedAt ?? now;
  if (stage !== "published" && item.stage === "published") publishedAt = null;

  out.push({
    sql: `UPDATE content_items SET stage = ?, status = ?, published_at = ?, board_position = COALESCE(?, board_position),
            updated_at = ?, version = version + 1, device_id = ? WHERE id = ?`,
    params: [stage, status, publishedAt, extra.position ?? null, now, s.deviceId, item.id],
  });
  if (stage !== item.stage) out.push(history(s, item.id, "stage", item.stage, stage, now));
  if (status !== item.status) out.push(history(s, item.id, "status", item.status, status, now));
  if (stage !== item.stage && PRODUCTION_STAGES.includes(stage)) out.push(productionActivity(s, item.id, item.title, now));
  if (stage === "published" && item.stage !== "published") out.push(publishedActivity(s, item.id, item.title, publishedAt!));
  // Moving a card out of "Publicado" means it was not published: the heatmap must say so.
  if (stage !== "published" && item.stage === "published") out.push(retractPublished(s, item.id, now));
  return out;
}

/**
 * Moves a card on the board. `before`/`after` are the ids of the cards that
 * will surround it in the target column (null at the edges).
 */
export async function moveContent(
  s: Session,
  id: string,
  target: { stage: Stage; afterId?: string | null; beforeId?: string | null },
): Promise<void> {
  if (!STAGES.includes(target.stage)) throw new ValidationError("Etapa inválida.");
  const item = await current(s, id);
  const now = s.now();
  const neighbours = [target.afterId, target.beforeId].filter((x): x is string => !!x && x !== id);
  const rows = neighbours.length
    ? await s.driver.select<{ id: string; board_position: number }>(
        `SELECT id, board_position FROM content_items WHERE id IN (${neighbours.map(() => "?").join(",")})`,
        neighbours,
      )
    : [];
  const pos = (nid?: string | null) => rows.find((r) => r.id === nid)?.board_position;
  const after = pos(target.afterId);
  const before = pos(target.beforeId);

  const statements: Statement[] = [];
  let position: number;
  if (after !== undefined && before !== undefined) {
    if (before - after < 1e-6) {
      // Gap exhausted: renumber the column, then place between.
      const column = await s.driver.select<{ id: string }>(
        "SELECT id FROM content_items WHERE stage = ? AND deleted_at IS NULL AND id <> ? ORDER BY board_position, created_at",
        [target.stage, id],
      );
      let p = 0;
      let placed = 0;
      for (const c of column) {
        p += 1024;
        statements.push({ sql: "UPDATE content_items SET board_position = ? WHERE id = ?", params: [p, c.id] });
        if (c.id === target.afterId) {
          p += 1024;
          placed = p;
        }
      }
      position = placed || p + 1024;
    } else position = (after + before) / 2;
  } else if (after !== undefined) position = after + 1024;
  else if (before !== undefined) position = before - 1024;
  else position = await positionAtEnd(s, target.stage);

  statements.push(...stageChange(s, item, target.stage, now, { position }));
  await s.driver.batch(statements);
}

/** The calendar's status picker. Picking a status moves the card accordingly. */
export async function setContentStatus(s: Session, id: string, status: ContentStatus): Promise<void> {
  if (!CONTENT_STATUSES.includes(status)) throw new ValidationError("Status inválido.");
  const item = await current(s, id);
  if (status === item.status) return;
  const now = s.now();
  if (status === "cancelled") {
    await s.driver.batch(stageChange(s, item, item.stage, now, { cancelled: true }));
    return;
  }
  if (status === "scheduled" && item.scheduledAt == null) {
    throw new ValidationError("Defina uma data para agendar este conteúdo.");
  }
  const stage = stageForStatus(status, item.stage);
  const position = stage !== item.stage ? await positionAtEnd(s, stage) : undefined;
  await s.driver.batch(stageChange(s, item, stage, now, { position, cancelled: false }));
}

export async function scheduleContent(s: Session, id: string, schedule: Schedule | null): Promise<void> {
  const item = await current(s, id);
  if (item.stage === "published") {
    throw new ValidationError("Este conteúdo já foi publicado. Ajuste a data de publicação no painel do conteúdo.");
  }
  const [scheduledAt, scheduledTz, allDay] = scheduleColumns(s, schedule);
  const before = scheduleValue(item.schedule);
  const after = scheduleValue(schedule);
  if (before === after && item.scheduledAt === scheduledAt) return;
  const now = s.now();
  const status: ContentStatus = item.status === "cancelled" ? "cancelled" : deriveStatus(item.stage, scheduledAt != null);
  const statements: Statement[] = [
    {
      sql: `UPDATE content_items SET scheduled_at = ?, scheduled_tz = ?, scheduled_all_day = ?, status = ?,
              updated_at = ?, version = version + 1, device_id = ? WHERE id = ?`,
      params: [scheduledAt, scheduledTz, allDay, status, now, s.deviceId, id],
    },
    history(s, id, "schedule", before, after, now),
  ];
  if (status !== item.status) statements.push(history(s, id, "status", item.status, status, now));
  await s.driver.batch(statements);
}

/** Corrects the day a content was published (it may have gone out before it was marked). */
export async function setPublishedDate(s: Session, id: string, date: string): Promise<void> {
  const item = await current(s, id);
  if (item.stage !== "published") throw new ValidationError("Só conteúdos publicados têm data de publicação.");
  if (!isDate(date)) throw new ValidationError("Data inválida.");
  const today = localDate(s.now());
  if (date > today) throw new ValidationError("A data de publicação não pode estar no futuro.");
  const old = item.publishedAt == null ? null : localDate(item.publishedAt);
  if (old === date) return;
  const now = s.now();
  const at = date === today ? now : new Date(parseLocalDate(date).setHours(12)).getTime();
  await s.driver.batch([
    {
      sql: "UPDATE content_items SET published_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
      params: [at, now, s.deviceId, id],
    },
    {
      sql: `UPDATE activities SET occurred_at = ?, local_date = ?, updated_at = ?, version = version + 1, device_id = ?
            WHERE entity_type = 'content' AND entity_id = ? AND type = 'content_published' AND deleted_at IS NULL`,
      params: [at, date, now, s.deviceId, id],
    },
    history(s, id, "published", old, date, now),
  ]);
}

export async function setPlatforms(s: Session, id: string, list: ContentPlatform[]): Promise<void> {
  const item = await current(s, id);
  const wanted = cleanPlatforms(list);
  const before = platformsValue(item.platforms);
  const after = platformsValue(wanted);
  if (before === after) return;
  const now = s.now();
  const rows = await s.driver.select<{ id: string; platform: Platform; format: string }>(
    "SELECT id, platform, format FROM content_platforms WHERE content_item_id = ? AND deleted_at IS NULL",
    [id],
  );
  const statements: Statement[] = [];
  for (const r of rows) {
    const w = wanted.find((p) => p.platform === r.platform);
    if (!w) {
      statements.push({
        sql: "UPDATE content_platforms SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
        params: [now, now, s.deviceId, r.id],
      });
    } else if (w.format !== r.format) {
      statements.push({
        sql: "UPDATE content_platforms SET format = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
        params: [w.format, now, s.deviceId, r.id],
      });
    }
  }
  for (const w of wanted) {
    if (!rows.some((r) => r.platform === w.platform)) {
      statements.push({
        sql: `INSERT INTO content_platforms (id, content_item_id, platform, format, created_at, updated_at, device_id)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        params: [uuidv7(now), id, w.platform, w.format, now, now, s.deviceId],
      });
    }
  }
  statements.push(bump(s, id, now), history(s, id, "platforms", before || null, after || null, now));
  await s.driver.batch(statements);
}

// ─── Subtasks ───────────────────────────────────────────────────────────────

export async function addTask(s: Session, contentId: string, title: string): Promise<string> {
  const clean = title.replace(/\s+/g, " ").trim();
  if (!clean) throw new ValidationError("Descreva a subtarefa.");
  if (clean.length > 200) throw new ValidationError("Use até 200 caracteres.");
  await current(s, contentId);
  const now = s.now();
  const id = uuidv7(now);
  const [row] = await s.driver.select<{ p: number | null }>(
    "SELECT MAX(position) AS p FROM tasks WHERE content_item_id = ? AND deleted_at IS NULL",
    [contentId],
  );
  await s.driver.batch([
    {
      sql: `INSERT INTO tasks (id, content_item_id, title, position, created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      params: [id, contentId, clean, (row?.p ?? 0) + 1, now, now, s.deviceId],
    },
    bump(s, contentId, now),
    history(s, contentId, "task_added", null, clean, now),
  ]);
  return id;
}

async function task(s: Session, taskId: string) {
  const [t] = await s.driver.select<{ id: string; content_item_id: string; title: string; is_done: number }>(
    "SELECT id, content_item_id, title, is_done FROM tasks WHERE id = ? AND deleted_at IS NULL",
    [taskId],
  );
  if (!t) throw new ValidationError("Esta subtarefa não existe mais.");
  return t;
}

export async function setTaskDone(s: Session, taskId: string, done: boolean): Promise<void> {
  const t = await task(s, taskId);
  if ((t.is_done === 1) === done) return;
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE tasks SET is_done = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
      params: [done ? 1 : 0, now, s.deviceId, taskId],
    },
    bump(s, t.content_item_id, now),
    history(s, t.content_item_id, done ? "task_done" : "task_reopened", null, t.title, now),
  ]);
}

export async function renameTask(s: Session, taskId: string, title: string): Promise<void> {
  const t = await task(s, taskId);
  const clean = title.replace(/\s+/g, " ").trim();
  if (!clean) throw new ValidationError("Descreva a subtarefa.");
  if (clean === t.title) return;
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE tasks SET title = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
      params: [clean.slice(0, 200), now, s.deviceId, taskId],
    },
    bump(s, t.content_item_id, now),
  ]);
}

export async function removeTask(s: Session, taskId: string): Promise<void> {
  const t = await task(s, taskId);
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE tasks SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
      params: [now, now, s.deviceId, taskId],
    },
    bump(s, t.content_item_id, now),
    history(s, t.content_item_id, "task_removed", t.title, null, now),
  ]);
}

// ─── Delete / restore ───────────────────────────────────────────────────────

/** Soft delete. An idea converted into this content goes back to "Aprovada". */
export async function deleteContent(s: Session, id: string): Promise<void> {
  const now = s.now();
  const res = await s.driver.batch([
    {
      sql: "UPDATE content_items SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL",
      params: [now, now, s.deviceId, id],
    },
    {
      sql: `UPDATE ideas SET status = 'approved', content_item_id = NULL, updated_at = ?, version = version + 1, device_id = ?
            WHERE content_item_id = ? AND deleted_at IS NULL`,
      params: [now, s.deviceId, id],
    },
  ]);
  if (res.rowsAffected === 0) throw new ValidationError("Este conteúdo não existe mais.");
}

export async function restoreContent(s: Session, id: string): Promise<void> {
  const [row] = await s.driver.select<{ idea_id: string | null; deleted_at: number | null }>(
    "SELECT idea_id, deleted_at FROM content_items WHERE id = ?",
    [id],
  );
  if (!row || row.deleted_at == null) return;
  const now = s.now();
  const statements: Statement[] = [
    {
      sql: "UPDATE content_items SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
      params: [now, s.deviceId, id],
    },
    history(s, id, "restored", null, null, now),
  ];
  if (row.idea_id) {
    statements.push({
      sql: `UPDATE ideas SET status = 'converted', content_item_id = ?, updated_at = ?, version = version + 1, device_id = ?
            WHERE id = ? AND content_item_id IS NULL AND deleted_at IS NULL`,
      params: [id, now, s.deviceId, row.idea_id],
    });
  }
  await s.driver.batch(statements);
}

export async function contentCount(s: Session): Promise<number> {
  const [row] = await s.driver.select<{ n: number }>(
    "SELECT COUNT(*) AS n FROM content_items WHERE deleted_at IS NULL AND status <> 'cancelled'",
  );
  return row?.n ?? 0;
}
