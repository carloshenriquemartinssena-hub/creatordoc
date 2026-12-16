import { localDate } from "@/lib/time";
import type { Session } from "./session";
import { isDesktop, native } from "./native";

// Tables exported for the user. Local plumbing (sync log, device registry) is
// not user data and stays out; soft-deleted rows are excluded.
const EXPORT_TABLES = [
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

/** Saves through the native dialog on desktop, or as a download in the browser. */
export async function saveExport(name: string, ext: "json" | "csv", contents: string): Promise<boolean> {
  const fileName = `${name}-${localDate()}.${ext}`;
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
