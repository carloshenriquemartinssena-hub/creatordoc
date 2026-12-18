import { uuidv7 } from "@/lib/ids";
import { addDaysTo, daysBetween } from "@/lib/period";
import { zonedDate } from "@/lib/zoned";
import type { SqlValue, Statement } from "../db/types";
import { ValidationError, type Session } from "../session";
import {
  calendarDate,
  createContent,
  getContent,
  listBoard,
  PLATFORM_FORMATS,
  PLATFORMS,
  updateContent,
  type ContentItem,
  type Platform,
} from "./content";
import { listIdeas, type Idea } from "./ideas";

/**
 * Content Series Builder (docs/adr/0009). A series is a plan (objective,
 * audience, platform, format, cadence) whose episodes are ordinary content
 * cards with `series_id`, ordered by `series_position`. Ideas tagged with the
 * series are its candidate episodes. Nothing here creates an episode on its
 * own: suggestions only point at what the data shows.
 */

export const SERIES_STATUSES = ["active", "paused", "finished"] as const;
export type SeriesStatus = (typeof SERIES_STATUSES)[number];

export const SERIES_STATUS_LABEL: Record<SeriesStatus, string> = {
  active: "Ativa",
  paused: "Pausada",
  finished: "Encerrada",
};

export const MAX_SERIES_TEXT = 2000;

export interface SeriesPlan {
  id: string;
  name: string;
  description: string;
  objective: string;
  audience: string;
  platform: Platform | null;
  format: string;
  cadenceDays: number | null;
  status: SeriesStatus;
  createdAt: number;
  updatedAt: number;
}

export interface SeriesSummary extends SeriesPlan {
  episodes: number;
  published: number;
  /** Unpublished episodes, cancelled ones left out. */
  inProgress: number;
  /** Ideas of the series that did not become an episode yet. */
  pendingIdeas: number;
  lastPublishedAt: number | null;
  /** Earliest scheduled, unpublished episode. */
  nextScheduledAt: number | null;
}

export interface SeriesDetail {
  plan: SeriesPlan;
  episodes: ContentItem[];
  ideas: Idea[];
}

interface SeriesRow {
  id: string;
  name: string;
  description: string;
  objective: string;
  audience: string;
  platform: Platform | null;
  format: string;
  cadence_days: number | null;
  status: SeriesStatus;
  created_at: number;
  updated_at: number;
}

const SELECT_SERIES = `SELECT id, name, description, objective, audience, platform, format, cadence_days, status,
  created_at, updated_at FROM series`;

function mapPlan(r: SeriesRow): SeriesPlan {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    objective: r.objective,
    audience: r.audience,
    platform: r.platform,
    format: r.format,
    cadenceDays: r.cadence_days,
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/** Episode order: position first; cards from before positions existed follow by creation. */
export function byEpisodeOrder(a: ContentItem, b: ContentItem): number {
  const pa = a.seriesPosition ?? Number.POSITIVE_INFINITY;
  const pb = b.seriesPosition ?? Number.POSITIVE_INFINITY;
  if (pa !== pb) return pa - pb;
  return a.createdAt - b.createdAt;
}

// ─── Queries ────────────────────────────────────────────────────────────────

export async function listSeriesPlans(s: Session): Promise<SeriesSummary[]> {
  const rows = await s.driver.select<
    SeriesRow & {
      episodes: number;
      published: number;
      in_progress: number;
      pending_ideas: number;
      last_published: number | null;
      next_scheduled: number | null;
    }
  >(
    `SELECT se.id, se.name, se.description, se.objective, se.audience, se.platform, se.format, se.cadence_days,
            se.status, se.created_at, se.updated_at,
            (SELECT COUNT(*) FROM content_items c WHERE c.series_id = se.id AND c.deleted_at IS NULL
               AND c.status <> 'cancelled') AS episodes,
            (SELECT COUNT(*) FROM content_items c WHERE c.series_id = se.id AND c.deleted_at IS NULL
               AND c.stage = 'published') AS published,
            (SELECT COUNT(*) FROM content_items c WHERE c.series_id = se.id AND c.deleted_at IS NULL
               AND c.stage <> 'published' AND c.status <> 'cancelled') AS in_progress,
            (SELECT COUNT(*) FROM ideas i WHERE i.series_id = se.id AND i.deleted_at IS NULL
               AND i.status NOT IN ('converted', 'archived')) AS pending_ideas,
            (SELECT MAX(c.published_at) FROM content_items c WHERE c.series_id = se.id AND c.deleted_at IS NULL
               AND c.stage = 'published') AS last_published,
            (SELECT MIN(c.scheduled_at) FROM content_items c WHERE c.series_id = se.id AND c.deleted_at IS NULL
               AND c.stage <> 'published' AND c.status <> 'cancelled' AND c.scheduled_at IS NOT NULL) AS next_scheduled
     FROM series se WHERE se.deleted_at IS NULL
     ORDER BY CASE se.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, se.name COLLATE NOCASE`,
  );
  return rows.map((r) => ({
    ...mapPlan(r),
    episodes: r.episodes,
    published: r.published,
    inProgress: r.in_progress,
    pendingIdeas: r.pending_ideas,
    lastPublishedAt: r.last_published,
    nextScheduledAt: r.next_scheduled,
  }));
}

export async function getSeriesPlan(s: Session, id: string): Promise<SeriesPlan | null> {
  const [row] = await s.driver.select<SeriesRow>(`${SELECT_SERIES} WHERE id = ? AND deleted_at IS NULL`, [id]);
  return row ? mapPlan(row) : null;
}

export async function getSeries(s: Session, id: string): Promise<SeriesDetail | null> {
  const plan = await getSeriesPlan(s, id);
  if (!plan) return null;
  const board = await listBoard(s, { includeCancelled: true });
  const episodes = board.filter((c) => c.seriesId === id).sort(byEpisodeOrder);
  const ideas = (await listIdeas(s, { seriesId: id, view: "all" })).filter((i) => i.status !== "converted");
  return { plan, episodes, ideas };
}

// ─── Commands ───────────────────────────────────────────────────────────────

export interface SeriesInput {
  name?: string;
  description?: string;
  objective?: string;
  audience?: string;
  platform?: Platform | null;
  format?: string;
  cadenceDays?: number | null;
  status?: SeriesStatus;
}

function cleanName(name: string): string {
  const n = name.replace(/\s+/g, " ").trim();
  if (!n) throw new ValidationError("Dê um nome à série.");
  if (n.length > 120) throw new ValidationError("Use um nome com até 120 caracteres.");
  return n;
}

function cleanText(value: string, label: string): string {
  const t = value.trim();
  if (t.length > MAX_SERIES_TEXT) throw new ValidationError(`${label}: use até ${MAX_SERIES_TEXT} caracteres.`);
  return t;
}

async function assertFreeName(s: Session, name: string, except?: string): Promise<void> {
  const rows = await s.driver.select<{ id: string }>(
    "SELECT id FROM series WHERE deleted_at IS NULL AND name = ? COLLATE NOCASE AND id <> ?",
    [name, except ?? ""],
  );
  if (rows.length) throw new ValidationError("Já existe uma série com esse nome.");
}

/** Validated column values for the fields present in `input`. */
function columns(input: SeriesInput, base: { platform: Platform | null; format: string }): Record<string, SqlValue> {
  const out: Record<string, SqlValue> = {};
  if (input.description !== undefined) out.description = cleanText(input.description, "Descrição");
  if (input.objective !== undefined) out.objective = cleanText(input.objective, "Objetivo");
  if (input.audience !== undefined) out.audience = cleanText(input.audience, "Público");
  const platform = input.platform !== undefined ? input.platform : base.platform;
  if (platform !== null && !PLATFORMS.includes(platform)) throw new ValidationError("Plataforma inválida.");
  let format = input.format !== undefined ? input.format.trim() : base.format;
  // A format only means something on its platform; changing the platform drops a format it lacks.
  if (!platform) format = "";
  else if (format && !PLATFORM_FORMATS[platform].some((f) => f.id === format)) {
    if (input.format !== undefined) throw new ValidationError("Formato inválido para essa plataforma.");
    format = "";
  }
  if (input.platform !== undefined) out.platform = platform;
  if (input.platform !== undefined || input.format !== undefined) out.format = format;
  if (input.cadenceDays !== undefined) {
    const c = input.cadenceDays;
    if (c !== null && (!Number.isInteger(c) || c < 1 || c > 90)) {
      throw new ValidationError("A cadência vai de 1 a 90 dias.");
    }
    out.cadence_days = c;
  }
  if (input.status !== undefined) {
    if (!SERIES_STATUSES.includes(input.status)) throw new ValidationError("Status inválido.");
    out.status = input.status;
  }
  return out;
}

export async function createSeriesPlan(s: Session, input: SeriesInput & { name: string }): Promise<string> {
  const name = cleanName(input.name);
  await assertFreeName(s, name);
  const cols: Record<string, SqlValue> = { ...columns(input, { platform: null, format: "" }), name };
  const now = s.now();
  const id = uuidv7(now);
  const keys = Object.keys(cols);
  await s.driver.batch([
    {
      sql: `INSERT INTO series (id, ${keys.join(", ")}, created_at, updated_at, device_id)
            VALUES (?, ${keys.map(() => "?").join(", ")}, ?, ?, ?)`,
      params: [id, ...keys.map((k) => cols[k]!), now, now, s.deviceId],
    },
  ]);
  return id;
}

export async function updateSeriesPlan(s: Session, id: string, patch: SeriesInput): Promise<void> {
  const plan = await getSeriesPlan(s, id);
  if (!plan) throw new ValidationError("Esta série não existe mais.");
  const cols = columns(patch, plan);
  if (patch.name !== undefined) {
    const name = cleanName(patch.name);
    if (name !== plan.name) {
      await assertFreeName(s, name, id);
      cols.name = name;
    }
  }
  const keys = Object.keys(cols);
  if (!keys.length) return;
  const now = s.now();
  await s.driver.batch([
    {
      sql: `UPDATE series SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ?, version = version + 1, device_id = ?
            WHERE id = ? AND deleted_at IS NULL`,
      params: [...keys.map((k) => cols[k]!), now, s.deviceId, id],
    },
  ]);
}

/**
 * Soft delete. Episodes and ideas keep their `series_id`, so restoring the
 * series brings them back together; while it is deleted they show no series.
 */
export async function deleteSeries(s: Session, id: string): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE series SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL",
      params: [now, now, s.deviceId, id],
    },
  ]);
}

export async function restoreSeries(s: Session, id: string): Promise<void> {
  const [row] = await s.driver.select<{ name: string }>("SELECT name FROM series WHERE id = ?", [id]);
  if (!row) return;
  const clash = await s.driver.select<{ id: string }>(
    "SELECT id FROM series WHERE deleted_at IS NULL AND name = ? COLLATE NOCASE AND id <> ?",
    [row.name, id],
  );
  if (clash.length) throw new ValidationError("Outra série já usa esse nome. Renomeie-a antes de restaurar.");
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE series SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
      params: [now, s.deviceId, id],
    },
  ]);
}

/** A new card at the end of the series, in the Backlog. */
export async function addEpisode(s: Session, seriesId: string, title: string): Promise<string> {
  const plan = await getSeriesPlan(s, seriesId);
  if (!plan) throw new ValidationError("Esta série não existe mais.");
  const platforms = plan.platform ? [{ platform: plan.platform, format: plan.format || PLATFORM_FORMATS[plan.platform][0]!.id }] : [];
  return createContent(s, { title, seriesId, platforms });
}

/** Moves an existing card into the series, at the end. */
export async function attachEpisode(s: Session, seriesId: string, contentId: string): Promise<void> {
  if (!(await getSeriesPlan(s, seriesId))) throw new ValidationError("Esta série não existe mais.");
  await updateContent(s, contentId, { seriesId });
}

export async function detachEpisode(s: Session, contentId: string): Promise<void> {
  await updateContent(s, contentId, { seriesId: null });
}

/** Rewrites the order of the series' episodes; ids not in the series are refused. */
export async function reorderEpisodes(s: Session, seriesId: string, orderedIds: string[]): Promise<void> {
  const rows = await s.driver.select<{ id: string }>(
    "SELECT id FROM content_items WHERE series_id = ? AND deleted_at IS NULL",
    [seriesId],
  );
  const inSeries = new Set(rows.map((r) => r.id));
  if (orderedIds.length !== inSeries.size || orderedIds.some((id) => !inSeries.has(id)) || new Set(orderedIds).size !== orderedIds.length) {
    throw new ValidationError("A lista de episódios mudou. Atualize e tente de novo.");
  }
  const now = s.now();
  const statements: Statement[] = orderedIds.map((id, i) => ({
    sql: `UPDATE content_items SET series_position = ?, updated_at = ?, version = version + 1, device_id = ?
          WHERE id = ? AND (series_position IS NULL OR series_position <> ?)`,
    params: [(i + 1) * 1024, now, s.deviceId, id, (i + 1) * 1024],
  }));
  await s.driver.batch(statements);
}

/** Moves one episode a step up or down (keyboard alternative to dragging). */
export async function moveEpisode(s: Session, contentId: string, step: -1 | 1): Promise<void> {
  const item = await getContent(s, contentId);
  if (!item?.seriesId) throw new ValidationError("Este conteúdo não está em uma série.");
  const detail = await getSeries(s, item.seriesId);
  if (!detail) throw new ValidationError("Esta série não existe mais.");
  const ids = detail.episodes.map((e) => e.id);
  const from = ids.indexOf(contentId);
  const to = from + step;
  if (from < 0 || to < 0 || to >= ids.length) return;
  [ids[from], ids[to]] = [ids[to]!, ids[from]!];
  await reorderEpisodes(s, item.seriesId, ids);
}

// ─── Continuity notes ───────────────────────────────────────────────────────

export interface SeriesNote {
  kind: "cadence_late" | "cadence_next" | "ideas_waiting" | "nothing_next" | "order_dates" | "paused_scheduled";
  title: string;
  evidence: string;
  action?: "schedule" | "add_episode" | "convert_idea" | "sort_by_date" | "resume";
}

const days = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "dia" : "dias"}`;
const dayLabel = (day: string) => {
  const [y, m, d] = day.split("-");
  return `${d}/${m}/${y}`;
};

/**
 * What the series' own data says about its continuity. Plain observations;
 * each names the episodes or dates it rests on, and none creates anything.
 */
export function seriesNotes(detail: SeriesDetail, today: string, tz: string): SeriesNote[] {
  const { plan } = detail;
  const out: SeriesNote[] = [];
  const live = detail.episodes.filter((e) => e.status !== "cancelled");
  const pending = live.filter((e) => e.stage !== "published");
  const upcoming = pending.filter((e) => e.schedule && e.schedule.date >= today);
  const dated = live
    .map((e) => ({ e, day: e.publishedAt != null ? zonedDate(e.publishedAt, tz) : calendarDate(e) }))
    .filter((x): x is { e: ContentItem; day: string } => x.day !== null);

  if (plan.status !== "active") {
    if (upcoming.length) {
      out.push({
        kind: "paused_scheduled",
        title: `A série está ${plan.status === "paused" ? "pausada" : "encerrada"}, mas tem episódio agendado`,
        evidence: upcoming.map((e) => `“${e.title}” em ${dayLabel(e.schedule!.date)}`).join("; ") + ".",
        action: "resume",
      });
    }
  } else {
    if (plan.cadenceDays && dated.length && !upcoming.length) {
      const last = dated.reduce((a, b) => (b.day > a.day ? b : a));
      const next = addDaysTo(last.day, plan.cadenceDays);
      const late = daysBetween(next, today);
      // An episode without a date, or whose date passed unpublished, can take the next slot.
      const hasUnscheduled = pending.some((e) => !e.schedule || e.schedule.date < today);
      if (late > 0) {
        out.push({
          kind: "cadence_late",
          title: `Pela cadência, o próximo episódio está ${days(late)} atrasado`,
          evidence: `O último episódio com data é “${last.e.title}” (${dayLabel(last.day)}) e a cadência da série é de ${days(plan.cadenceDays)}. Nenhum episódio está agendado daqui em diante.`,
          action: hasUnscheduled ? "schedule" : "add_episode",
        });
      } else {
        out.push({
          kind: "cadence_next",
          title: `Pela cadência, o próximo episódio sai por volta de ${dayLabel(next)}`,
          evidence: `${days(plan.cadenceDays)} depois de “${last.e.title}” (${dayLabel(last.day)}). Nenhum episódio está agendado ainda.`,
          action: hasUnscheduled ? "schedule" : "add_episode",
        });
      }
    }
    if (!pending.length) {
      const waiting = detail.ideas.filter((i) => i.status !== "archived");
      if (waiting.length) {
        out.push({
          kind: "ideas_waiting",
          title: `Nenhum episódio em preparação; ${waiting.length === 1 ? "1 ideia da série espera" : `${waiting.length} ideias da série esperam`}`,
          evidence: waiting
            .slice(0, 3)
            .map((i) => `“${i.title}”`)
            .join(", ") + (waiting.length > 3 ? ` e mais ${waiting.length - 3}.` : "."),
          action: "convert_idea",
        });
      } else if (live.length) {
        out.push({
          kind: "nothing_next",
          title: "Nenhum episódio em preparação",
          evidence: `${live.length === 1 ? "O único episódio da série já foi publicado" : `Os ${live.length} episódios da série já foram publicados`} e não há ideias guardadas para ela.`,
          action: "add_episode",
        });
      }
    }
  }

  // Order against dates: a later episode dated before an earlier one.
  const ordered = live.map((e) => dated.find((d) => d.e.id === e.id)).filter((d): d is { e: ContentItem; day: string } => !!d);
  for (let i = 1; i < ordered.length; i++) {
    const prev = ordered[i - 1]!;
    const cur = ordered[i]!;
    if (cur.day < prev.day) {
      out.push({
        kind: "order_dates",
        title: "A ordem dos episódios não bate com as datas",
        evidence: `“${cur.e.title}” vem depois de “${prev.e.title}” na série, mas a data dele (${dayLabel(cur.day)}) é anterior (${dayLabel(prev.day)}).`,
        action: "sort_by_date",
      });
      break;
    }
  }
  return out;
}

/** Episode ids sorted by their date; undated episodes keep their place after the dated ones. */
export function orderByDate(detail: SeriesDetail, tz: string): string[] {
  const dayOf = (e: ContentItem) => (e.publishedAt != null ? zonedDate(e.publishedAt, tz) : calendarDate(e));
  const dated = detail.episodes.filter((e) => dayOf(e) !== null);
  const undated = detail.episodes.filter((e) => dayOf(e) === null);
  dated.sort((a, b) => (dayOf(a)! < dayOf(b)! ? -1 : dayOf(a)! > dayOf(b)! ? 1 : byEpisodeOrder(a, b)));
  return [...dated, ...undated].map((e) => e.id);
}
