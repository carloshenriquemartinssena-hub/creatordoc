import { uuidv7 } from "@/lib/ids";
import { likePattern } from "@/lib/sql";
import { fold } from "../db/fold";
import type { SqlValue, Statement } from "../db/types";
import { ValidationError, type Session } from "../session";
import { activityInsert } from "./activities";
import { history, positionAtEnd, seriesPositionAtEnd } from "./content";

export const IDEA_STATUSES = ["new", "reviewing", "approved", "converted", "archived"] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];

export const IDEA_STATUS_LABEL: Record<IdeaStatus, string> = {
  new: "Nova",
  reviewing: "Em análise",
  approved: "Aprovada",
  converted: "Transformada em conteúdo",
  archived: "Arquivada",
};

export interface Idea {
  id: string;
  title: string;
  description: string;
  notes: string;
  category: string;
  status: IdeaStatus;
  isFavorite: boolean;
  seriesId: string | null;
  seriesName: string | null;
  contentItemId: string | null;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export interface IdeaReference {
  id: string;
  url: string;
  title: string;
  note: string;
  createdAt: number;
}

export interface Series {
  id: string;
  name: string;
  ideaCount: number;
}

export type IdeaView = "all" | "favorites" | IdeaStatus;

export interface IdeaFilter {
  search?: string;
  view?: IdeaView;
  category?: string;
  seriesId?: string;
  tag?: string;
}

interface IdeaRow {
  id: string;
  title: string;
  description: string;
  notes: string;
  category: string;
  status: IdeaStatus;
  is_favorite: number;
  series_id: string | null;
  series_name: string | null;
  content_item_id: string | null;
  tag_names: string | null;
  created_at: number;
  updated_at: number;
}

const TAG_SEP = "\u001f";

const SELECT_IDEA = `
  SELECT i.id, i.title, i.description, i.notes, i.category, i.status, i.is_favorite,
         i.series_id, s.name AS series_name, i.content_item_id, i.created_at, i.updated_at,
         (SELECT group_concat(name, char(31)) FROM (
            SELECT t.name FROM idea_tags it JOIN tags t ON t.id = it.tag_id
            WHERE it.idea_id = i.id AND it.deleted_at IS NULL AND t.deleted_at IS NULL
            ORDER BY t.name COLLATE NOCASE)) AS tag_names
  FROM ideas i
  LEFT JOIN series s ON s.id = i.series_id AND s.deleted_at IS NULL`;

function mapIdea(r: IdeaRow): Idea {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    notes: r.notes,
    category: r.category,
    status: r.status,
    isFavorite: r.is_favorite === 1,
    seriesId: r.series_id,
    seriesName: r.series_name,
    contentItemId: r.content_item_id,
    tags: r.tag_names ? r.tag_names.split(TAG_SEP) : [],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function cleanTitle(title: string): string {
  const t = title.replace(/\s+/g, " ").trim();
  if (!t) throw new ValidationError("A ideia precisa de um título.");
  if (t.length > 200) throw new ValidationError("Use um título com até 200 caracteres.");
  return t;
}

export function normalizeTags(names: string[]): string[] {
  const seen = new Map<string, string>();
  for (const raw of names) {
    const name = raw.trim().replace(/^#+/, "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (name && !seen.has(name.toLocaleLowerCase())) seen.set(name.toLocaleLowerCase(), name);
  }
  return [...seen.values()];
}

// ─── Queries ────────────────────────────────────────────────────────────────

export async function listIdeas(s: Session, filter: IdeaFilter = {}): Promise<Idea[]> {
  const where: string[] = ["i.deleted_at IS NULL"];
  const params: SqlValue[] = [];
  const view = filter.view ?? "all";

  if (view === "all") where.push("i.status <> 'archived'");
  else if (view === "favorites") where.push("i.is_favorite = 1 AND i.status <> 'archived'");
  else {
    where.push("i.status = ?");
    params.push(view);
  }
  if (filter.category !== undefined) {
    where.push("i.category = ?");
    params.push(filter.category);
  }
  if (filter.seriesId) {
    where.push("i.series_id = ?");
    params.push(filter.seriesId);
  }
  if (filter.tag) {
    where.push(`EXISTS (SELECT 1 FROM idea_tags it JOIN tags t ON t.id = it.tag_id
      WHERE it.idea_id = i.id AND it.deleted_at IS NULL AND t.deleted_at IS NULL AND t.name = ? COLLATE NOCASE)`);
    params.push(filter.tag);
  }
  const term = filter.search?.trim();
  if (term) {
    // fold() = case- and accent-insensitive on both sides (see db/fold.ts).
    const p = likePattern(fold(term));
    where.push(`(fold(i.title) LIKE ? ESCAPE '\\' OR fold(i.description) LIKE ? ESCAPE '\\'
      OR fold(i.notes) LIKE ? ESCAPE '\\' OR fold(i.category) LIKE ? ESCAPE '\\' OR fold(s.name) LIKE ? ESCAPE '\\'
      OR EXISTS (SELECT 1 FROM idea_tags it JOIN tags t ON t.id = it.tag_id
                 WHERE it.idea_id = i.id AND it.deleted_at IS NULL AND t.deleted_at IS NULL
                 AND fold(t.name) LIKE ? ESCAPE '\\'))`);
    params.push(p, p, p, p, p, p);
  }
  const rows = await s.driver.select<IdeaRow>(
    `${SELECT_IDEA} WHERE ${where.join(" AND ")} ORDER BY i.updated_at DESC, i.id DESC`,
    params,
  );
  return rows.map(mapIdea);
}

export async function getIdea(s: Session, id: string): Promise<Idea | null> {
  const rows = await s.driver.select<IdeaRow>(`${SELECT_IDEA} WHERE i.id = ? AND i.deleted_at IS NULL`, [id]);
  return rows[0] ? mapIdea(rows[0]) : null;
}

export interface IdeaCounts {
  all: number;
  favorites: number;
  byStatus: Record<IdeaStatus, number>;
}

export async function ideaCounts(s: Session): Promise<IdeaCounts> {
  const rows = await s.driver.select<{ status: IdeaStatus; n: number; fav: number }>(
    `SELECT status, COUNT(*) AS n, SUM(is_favorite) AS fav FROM ideas WHERE deleted_at IS NULL GROUP BY status`,
  );
  const byStatus = Object.fromEntries(IDEA_STATUSES.map((st) => [st, 0])) as Record<IdeaStatus, number>;
  let all = 0;
  let favorites = 0;
  for (const r of rows) {
    byStatus[r.status] = r.n;
    if (r.status !== "archived") {
      all += r.n;
      favorites += r.fav ?? 0;
    }
  }
  return { all, favorites, byStatus };
}

export async function listCategories(s: Session): Promise<{ name: string; n: number }[]> {
  return s.driver.select(
    `SELECT category AS name, COUNT(*) AS n FROM ideas
     WHERE deleted_at IS NULL AND category <> '' AND status <> 'archived'
     GROUP BY category COLLATE NOCASE ORDER BY category COLLATE NOCASE`,
  );
}

export async function listTags(s: Session): Promise<{ name: string; n: number }[]> {
  return s.driver.select(
    `SELECT t.name, COUNT(it.id) AS n FROM tags t
     LEFT JOIN idea_tags it ON it.tag_id = t.id AND it.deleted_at IS NULL
     LEFT JOIN ideas i ON i.id = it.idea_id AND i.deleted_at IS NULL
     WHERE t.deleted_at IS NULL GROUP BY t.id HAVING n > 0 ORDER BY t.name COLLATE NOCASE`,
  );
}

export async function listSeries(s: Session): Promise<Series[]> {
  const rows = await s.driver.select<{ id: string; name: string; n: number }>(
    `SELECT se.id, se.name, COUNT(i.id) AS n FROM series se
     LEFT JOIN ideas i ON i.series_id = se.id AND i.deleted_at IS NULL
     WHERE se.deleted_at IS NULL GROUP BY se.id ORDER BY se.name COLLATE NOCASE`,
  );
  return rows.map((r) => ({ id: r.id, name: r.name, ideaCount: r.n }));
}

export type ReferenceOwner = "idea" | "content";

export async function listReferences(s: Session, ownerId: string, owner: ReferenceOwner = "idea"): Promise<IdeaReference[]> {
  const rows = await s.driver.select<{ id: string; url: string; title: string; note: string; created_at: number }>(
    `SELECT id, url, title, note, created_at FROM reference_links
     WHERE owner_type = ? AND owner_id = ? AND deleted_at IS NULL ORDER BY created_at`,
    [owner, ownerId],
  );
  return rows.map((r) => ({ id: r.id, url: r.url, title: r.title, note: r.note, createdAt: r.created_at }));
}

// ─── Commands ───────────────────────────────────────────────────────────────

export interface NewIdea {
  title: string;
  description?: string;
  category?: string;
  status?: IdeaStatus;
  tags?: string[];
  seriesId?: string | null;
  isFavorite?: boolean;
}

/** Statements that attach `names` to the idea, creating missing tags. */
async function tagStatements(s: Session, ideaId: string, names: string[], now: number): Promise<Statement[]> {
  const wanted = normalizeTags(names);
  const existingTags = await s.driver.select<{ id: string; name: string }>(
    "SELECT id, name FROM tags WHERE deleted_at IS NULL",
  );
  const byLower = new Map(existingTags.map((t) => [t.name.toLocaleLowerCase(), t.id]));
  const current = await s.driver.select<{ id: string; tag_id: string }>(
    "SELECT id, tag_id FROM idea_tags WHERE idea_id = ? AND deleted_at IS NULL",
    [ideaId],
  );
  const out: Statement[] = [];
  const wantedIds = new Set<string>();
  for (const name of wanted) {
    let tagId = byLower.get(name.toLocaleLowerCase());
    if (!tagId) {
      tagId = uuidv7(now);
      byLower.set(name.toLocaleLowerCase(), tagId);
      out.push({
        sql: "INSERT INTO tags (id, name, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?)",
        params: [tagId, name, now, now, s.deviceId],
      });
    }
    wantedIds.add(tagId);
  }
  const currentIds = new Set(current.map((c) => c.tag_id));
  for (const link of current) {
    if (!wantedIds.has(link.tag_id)) {
      out.push({
        sql: "UPDATE idea_tags SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
        params: [now, now, s.deviceId, link.id],
      });
    }
  }
  for (const tagId of wantedIds) {
    if (!currentIds.has(tagId)) {
      out.push({
        sql: "INSERT INTO idea_tags (id, idea_id, tag_id, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?)",
        params: [uuidv7(now), ideaId, tagId, now, now, s.deviceId],
      });
    }
  }
  return out;
}

export async function createIdea(s: Session, input: NewIdea): Promise<string> {
  const title = cleanTitle(input.title);
  const now = s.now();
  const id = uuidv7(now);
  const statements: Statement[] = [
    {
      sql: `INSERT INTO ideas (id, title, description, category, status, is_favorite, series_id,
              created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        id,
        title,
        input.description?.trim() ?? "",
        input.category?.trim() ?? "",
        input.status ?? "new",
        input.isFavorite ?? false,
        input.seriesId ?? null,
        now,
        now,
        s.deviceId,
      ],
    },
    ...(await tagStatements(s, id, input.tags ?? [], now)),
    activityInsert(s, { type: "idea_created", title, entityType: "idea", entityId: id }),
  ];
  await s.driver.batch(statements);
  return id;
}

export interface IdeaPatch {
  title?: string;
  description?: string;
  notes?: string;
  category?: string;
  status?: Exclude<IdeaStatus, "converted">;
  isFavorite?: boolean;
  seriesId?: string | null;
}

const COLUMN: Record<keyof IdeaPatch, string> = {
  title: "title",
  description: "description",
  notes: "notes",
  category: "category",
  status: "status",
  isFavorite: "is_favorite",
  seriesId: "series_id",
};

function bump(s: Session, ideaId: string, now: number, owner: ReferenceOwner = "idea"): Statement {
  const table = owner === "idea" ? "ideas" : "content_items";
  return {
    sql: `UPDATE ${table} SET updated_at = ?, version = version + 1, device_id = ? WHERE id = ?`,
    params: [now, s.deviceId, ideaId],
  };
}

export async function updateIdea(s: Session, id: string, patch: IdeaPatch): Promise<void> {
  const sets: string[] = [];
  const params: SqlValue[] = [];
  for (const key of Object.keys(patch) as (keyof IdeaPatch)[]) {
    let value = patch[key];
    if (value === undefined) continue;
    if (key === "title") value = cleanTitle(value as string);
    if (key === "category" && typeof value === "string") value = value.trim().slice(0, 60);
    if (key === "status" && !IDEA_STATUSES.includes(value as IdeaStatus)) {
      throw new ValidationError("Status inválido.");
    }
    sets.push(`${COLUMN[key]} = ?`);
    params.push(value as SqlValue);
  }
  if (sets.length === 0) return;
  const now = s.now();
  const res = await s.driver.batch([
    {
      sql: `UPDATE ideas SET ${sets.join(", ")}, updated_at = ?, version = version + 1, device_id = ?
            WHERE id = ? AND deleted_at IS NULL`,
      params: [...params, now, s.deviceId, id],
    },
  ]);
  if (res.rowsAffected === 0) throw new ValidationError("Esta ideia não existe mais.");
}

export async function setIdeaTags(s: Session, id: string, names: string[]): Promise<void> {
  const now = s.now();
  const statements = await tagStatements(s, id, names, now);
  if (statements.length) await s.driver.batch([...statements, bump(s, id, now)]);
}

/** Soft delete, so it can be undone and later propagate to other devices. */
export async function deleteIdea(s: Session, id: string): Promise<void> {
  const now = s.now();
  const tomb = [now, now, s.deviceId];
  await s.driver.batch([
    {
      sql: "UPDATE ideas SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL",
      params: [...tomb, id],
    },
    {
      sql: "UPDATE idea_tags SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE idea_id = ? AND deleted_at IS NULL",
      params: [...tomb, id],
    },
  ]);
}

export async function restoreIdea(s: Session, id: string, deletedAt?: number): Promise<void> {
  const now = s.now();
  const rows = await s.driver.select<{ deleted_at: number | null }>("SELECT deleted_at FROM ideas WHERE id = ?", [id]);
  const when = deletedAt ?? rows[0]?.deleted_at;
  if (when == null) return;
  await s.driver.batch([
    {
      sql: "UPDATE ideas SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
      params: [now, s.deviceId, id],
    },
    {
      // Only links removed together with the idea come back.
      sql: "UPDATE idea_tags SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE idea_id = ? AND deleted_at = ?",
      params: [now, s.deviceId, id, when],
    },
  ]);
}

export async function createSeries(s: Session, name: string): Promise<string> {
  const clean = name.replace(/\s+/g, " ").trim();
  if (!clean) throw new ValidationError("Dê um nome à série.");
  const existing = await s.driver.select<{ id: string }>(
    "SELECT id FROM series WHERE deleted_at IS NULL AND name = ? COLLATE NOCASE",
    [clean],
  );
  if (existing[0]) return existing[0].id;
  const now = s.now();
  const id = uuidv7(now);
  await s.driver.batch([
    {
      sql: "INSERT INTO series (id, name, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?)",
      params: [id, clean, now, now, s.deviceId],
    },
  ]);
  return id;
}

export function normalizeUrl(raw: string): string {
  const url = raw.trim();
  if (!url) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return url;
  if (/^[\w-]+(\.[\w-]+)+(\/|$)/.test(url)) return `https://${url}`;
  return url;
}

export async function addReference(
  s: Session,
  ownerId: string,
  input: { url?: string; title?: string; note?: string },
  owner: ReferenceOwner = "idea",
): Promise<string> {
  const url = normalizeUrl(input.url ?? "");
  const title = (input.title ?? "").trim();
  const note = (input.note ?? "").trim();
  if (!url && !title && !note) throw new ValidationError("Informe um link, um título ou uma anotação.");
  const now = s.now();
  const id = uuidv7(now);
  await s.driver.batch([
    {
      sql: `INSERT INTO reference_links (id, owner_type, owner_id, url, title, note, created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [id, owner, ownerId, url, title, note, now, now, s.deviceId],
    },
    bump(s, ownerId, now, owner),
  ]);
  return id;
}

export async function removeReference(
  s: Session,
  ownerId: string,
  referenceId: string,
  owner: ReferenceOwner = "idea",
): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE reference_links SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
      params: [now, now, s.deviceId, referenceId],
    },
    bump(s, ownerId, now, owner),
  ]);
}

/**
 * Turns an idea into a planned content item (spec §6). The content starts in
 * the board's "Ideias aprovadas" column and keeps a link back to the idea.
 */
export async function convertIdeaToContent(s: Session, ideaId: string): Promise<string> {
  const idea = await getIdea(s, ideaId);
  if (!idea) throw new ValidationError("Esta ideia não existe mais.");
  if (idea.contentItemId) throw new ValidationError("Esta ideia já foi transformada em conteúdo.");
  const now = s.now();
  const contentId = uuidv7(now);
  const position = await positionAtEnd(s, "approved");
  // The new card joins the end of the idea's series, if it has one.
  const seriesPosition = idea.seriesId ? await seriesPositionAtEnd(s, idea.seriesId) : null;
  await s.driver.batch([
    {
      sql: `INSERT INTO content_items (id, title, description, notes, status, stage, board_position, idea_id, series_id,
              series_position, created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, 'planned', 'approved', ?, ?, ?, ?, ?, ?, ?)`,
      params: [contentId, idea.title, idea.description, idea.notes, position, idea.id, idea.seriesId, seriesPosition, now, now, s.deviceId],
    },
    history(s, contentId, "created", null, "approved", now),
    // References travel with the idea, so the research is at hand while producing.
    ...(await listReferences(s, idea.id)).map((r) => ({
      sql: `INSERT INTO reference_links (id, owner_type, owner_id, url, title, note, created_at, updated_at, device_id)
            VALUES (?, 'content', ?, ?, ?, ?, ?, ?, ?)`,
      params: [uuidv7(now), contentId, r.url, r.title, r.note, now, now, s.deviceId],
    })),
    {
      sql: `UPDATE ideas SET status = 'converted', content_item_id = ?, updated_at = ?, version = version + 1,
              device_id = ? WHERE id = ?`,
      params: [contentId, now, s.deviceId, idea.id],
    },
  ]);
  return contentId;
}

export async function ideasTotal(s: Session): Promise<number> {
  const rows = await s.driver.select<{ n: number }>("SELECT COUNT(*) AS n FROM ideas WHERE deleted_at IS NULL");
  return rows[0]?.n ?? 0;
}

