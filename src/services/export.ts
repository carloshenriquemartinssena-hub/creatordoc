import { localDate } from "@/lib/time";
import type { Session } from "./session";
import { isDesktop, native, isAndroidApp } from "./native";

// Tables exported for the user. Local plumbing (sync log, device registry) is
// not user data and stays out; soft-deleted rows are excluded.
export const EXPORT_TABLES = [
  "ideas",
  "tags",
  "idea_tags",
  "series",
  "reference_links",
  "content_items",
  "content_platforms",
  "tasks",
  "content_history",
  "calendar_events",
  "activities",
  "goals",
  "creator_profiles",
  "work_sessions",
  "recommendation_feedback",
  "preflight_reviews",
  "preflight_runs",
  "preflight_findings",
  "preflight_covers",
  "personas",
  "experiments",
  "experiment_results",
  "assets",
  "asset_tags",
  "content_assets",
  "content_templates",
  "carousels",
  "carousel_slides",
  "publications",
  "publication_targets",
  "analytics_imports",
  "analytics_rows",
  "assistant_threads",
  "assistant_messages",
  "autopsies",
  "file_copies",
] as const;

export async function buildJsonExport(s: Session, appVersion: string): Promise<string> {
  const tables: Record<string, unknown[]> = {};
  for (const t of EXPORT_TABLES) {
    tables[t] = await s.driver.select(`SELECT * FROM ${t} WHERE deleted_at IS NULL`);
  }
  const settings = await s.driver.select("SELECT key, value FROM user_settings");
  return JSON.stringify(
    { format: "creatordoc-export", formatVersion: 1, appVersion, exportedAt: new Date(s.now()).toISOString(), tables, settings },
    null,
    2,
  );
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: Record<string, unknown>[], columns: { key: string; label: string }[]): string {
  const head = columns.map((c) => csvCell(c.label)).join(",");
  const body = rows.map((r) => columns.map((c) => csvCell(r[c.key])).join(","));
  // BOM so Excel on Windows opens UTF-8 accents correctly.
  return "﻿" + [head, ...body].join("\r\n");
}

const iso = (ms: unknown) => (typeof ms === "number" ? new Date(ms).toISOString() : "");

export async function buildIdeasCsv(s: Session): Promise<string> {
  const rows = await s.driver.select<Record<string, unknown>>(
    `SELECT i.id, i.title, i.description, i.notes, i.category, i.status, i.is_favorite, se.name AS series,
            (SELECT group_concat(t.name, '; ') FROM idea_tags it JOIN tags t ON t.id = it.tag_id
              WHERE it.idea_id = i.id AND it.deleted_at IS NULL AND t.deleted_at IS NULL) AS tags,
            i.created_at, i.updated_at
     FROM ideas i LEFT JOIN series se ON se.id = i.series_id
     WHERE i.deleted_at IS NULL ORDER BY i.created_at`,
  );
  return toCsv(
    rows.map((r) => ({ ...r, created_at: iso(r.created_at), updated_at: iso(r.updated_at) })),
    [
      { key: "id", label: "id" },
      { key: "title", label: "titulo" },
      { key: "description", label: "descricao" },
      { key: "notes", label: "anotacoes" },
      { key: "category", label: "categoria" },
      { key: "status", label: "status" },
      { key: "is_favorite", label: "favorita" },
      { key: "series", label: "serie" },
      { key: "tags", label: "tags" },
      { key: "created_at", label: "criada_em" },
      { key: "updated_at", label: "modificada_em" },
    ],
  );
}

export async function buildActivitiesCsv(s: Session): Promise<string> {
  const rows = await s.driver.select<Record<string, unknown>>(
    `SELECT id, type, local_date, occurred_at, title, note, entity_type, entity_id
     FROM activities WHERE deleted_at IS NULL ORDER BY occurred_at`,
  );
  return toCsv(
    rows.map((r) => ({ ...r, occurred_at: iso(r.occurred_at) })),
    [
      { key: "id", label: "id" },
      { key: "type", label: "tipo" },
      { key: "local_date", label: "dia" },
      { key: "occurred_at", label: "momento" },
      { key: "title", label: "titulo" },
      { key: "note", label: "nota" },
      { key: "entity_type", label: "origem" },
      { key: "entity_id", label: "origem_id" },
    ],
  );
}

export async function buildContentCsv(s: Session): Promise<string> {
  const rows = await s.driver.select<Record<string, unknown>>(
    `SELECT c.id, c.title, c.description, c.notes, c.stage, c.status, c.priority,
            c.scheduled_at, c.scheduled_all_day, c.scheduled_tz, c.due_at, c.published_at, c.file_path,
            se.name AS series,
            (SELECT group_concat(platform || ' (' || format || ')', '; ') FROM content_platforms p
              WHERE p.content_item_id = c.id AND p.deleted_at IS NULL) AS platforms,
            (SELECT COUNT(*) FROM tasks t WHERE t.content_item_id = c.id AND t.deleted_at IS NULL) AS tasks,
            (SELECT COUNT(*) FROM tasks t WHERE t.content_item_id = c.id AND t.deleted_at IS NULL AND t.is_done = 1) AS tasks_done,
            c.created_at, c.updated_at
     FROM content_items c LEFT JOIN series se ON se.id = c.series_id
     WHERE c.deleted_at IS NULL ORDER BY COALESCE(c.published_at, c.scheduled_at, c.created_at)`,
  );
  return toCsv(
    rows.map((r) => ({
      ...r,
      scheduled_at: r.scheduled_at == null ? "" : r.scheduled_all_day ? localDate(r.scheduled_at as number) : iso(r.scheduled_at),
      due_at: r.due_at == null ? "" : localDate(r.due_at as number),
      published_at: iso(r.published_at),
      created_at: iso(r.created_at),
      updated_at: iso(r.updated_at),
    })),
    [
      { key: "id", label: "id" },
      { key: "title", label: "titulo" },
      { key: "description", label: "descricao" },
      { key: "notes", label: "anotacoes" },
      { key: "stage", label: "etapa" },
      { key: "status", label: "status" },
      { key: "priority", label: "prioridade" },
      { key: "platforms", label: "plataformas" },
      { key: "scheduled_at", label: "data_planejada" },
      { key: "scheduled_tz", label: "fuso" },
      { key: "due_at", label: "prazo" },
      { key: "published_at", label: "publicado_em" },
      { key: "series", label: "serie" },
      { key: "tasks_done", label: "subtarefas_concluidas" },
      { key: "tasks", label: "subtarefas" },
      { key: "file_path", label: "arquivo" },
      { key: "created_at", label: "criado_em" },
      { key: "updated_at", label: "modificado_em" },
    ],
  );
}

/**
 * Saves through the native dialog on desktop, to Downloads/IMUNIXX on Android
 * (returns where), or as a download in the browser. False when cancelled.
 */
export async function saveExport(name: string, ext: "json" | "csv", contents: string): Promise<boolean | string> {
  const fileName = `${name}-${localDate()}.${ext}`;
  if (isAndroidApp) return native.exportToDownloads(fileName, contents);
  if (isDesktop) {
    const path = await native.pickSavePath(fileName, ext);
    if (!path) return false;
    await native.exportWriteFile(path, contents);
    return true;
  }
  const blob = new Blob([contents], { type: ext === "json" ? "application/json" : "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(a.href);
  return true;
}
