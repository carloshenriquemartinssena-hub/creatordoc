/**
 * Asset Manager (spec §12, ADR 0013). Every asset is a reference to the
 * user's original file: the app stores the path and what it read about the
 * file, never a copy. The same path is listed once.
 */
import { fileNameOf } from "@/lib/files";
import { uuidv7 } from "@/lib/ids";
import { likePattern, placeholders } from "@/lib/sql";
import type { Statement } from "../db/types";
import { ValidationError, type Session } from "../session";
import { normalizeTags } from "./ideas";

export const ASSET_KINDS = ["video", "image", "thumbnail", "audio", "logo", "document", "reference", "other"] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

export const ASSET_KIND_LABEL: Record<AssetKind, string> = {
  video: "Vídeo",
  image: "Imagem",
  thumbnail: "Thumbnail",
  audio: "Áudio",
  logo: "Logo",
  document: "Documento",
  reference: "Referência",
  other: "Outro",
};

/** Browser preview: the browser never tells where a file lives. */
export const BROWSER_PATH_PREFIX = "navegador:";

const EXT_KIND: Record<string, AssetKind> = {};
for (const e of ["mp4", "mov", "mkv", "avi", "webm", "m4v", "wmv", "mts"]) EXT_KIND[e] = "video";
for (const e of ["jpg", "jpeg", "png", "webp", "gif", "heic", "bmp", "tif", "tiff", "psd", "svg", "avif"]) EXT_KIND[e] = "image";
for (const e of ["mp3", "wav", "m4a", "aac", "flac", "ogg", "opus", "wma"]) EXT_KIND[e] = "audio";
for (const e of ["pdf", "doc", "docx", "txt", "md", "rtf", "odt", "xls", "xlsx", "csv", "ppt", "pptx", "srt", "vtt"]) EXT_KIND[e] = "document";

export function fileExt(path: string): string {
  const base = baseName(path);
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

export function baseName(path: string): string {
  return fileNameOf(path.replace(/^navegador:/, ""));
}

/** A first guess from the name; the person can change it. */
export function guessKind(path: string): AssetKind {
  const name = baseName(path).toLowerCase();
  const kind = EXT_KIND[fileExt(path)] ?? "other";
  if (kind === "image" && /thumb|capa|miniatura/.test(name)) return "thumbnail";
  if (kind === "image" && /logo/.test(name)) return "logo";
  return kind;
}

export interface Asset {
  id: string;
  name: string;
  path: string;
  kind: AssetKind;
  ext: string;
  sizeBytes: number | null;
  modifiedAt: number | null;
  checkedAt: number | null;
  missing: boolean;
  notes: string;
  tags: string[];
  contentCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface FileFacts {
  path: string;
  name?: string;
  sizeBytes?: number | null;
  modifiedAt?: number | null;
  /** false: the file was not found when it was read. */
  exists?: boolean;
}

export interface AssetFilter {
  search?: string;
  kind?: AssetKind;
  tag?: string;
  contentId?: string;
  missingOnly?: boolean;
}

interface AssetRow {
  id: string;
  name: string;
  path: string;
  kind: AssetKind;
  ext: string;
  size_bytes: number | null;
  modified_at: number | null;
  checked_at: number | null;
  missing: number;
  notes: string;
  tag_names: string | null;
  content_count: number;
  created_at: number;
  updated_at: number;
}

const SELECT_ASSET = `
  SELECT a.id, a.name, a.path, a.kind, a.ext, a.size_bytes, a.modified_at, a.checked_at, a.missing, a.notes,
         a.created_at, a.updated_at,
         (SELECT group_concat(name, char(31)) FROM (
            SELECT t.name FROM asset_tags at JOIN tags t ON t.id = at.tag_id
            WHERE at.asset_id = a.id AND at.deleted_at IS NULL AND t.deleted_at IS NULL
            ORDER BY t.name COLLATE NOCASE)) AS tag_names,
         (SELECT COUNT(*) FROM content_assets ca JOIN content_items c ON c.id = ca.content_item_id
            WHERE ca.asset_id = a.id AND ca.deleted_at IS NULL AND c.deleted_at IS NULL) AS content_count
  FROM assets a`;

function mapAsset(r: AssetRow): Asset {
  return {
    id: r.id,
    name: r.name,
    path: r.path,
    kind: r.kind,
    ext: r.ext,
    sizeBytes: r.size_bytes,
    modifiedAt: r.modified_at,
    checkedAt: r.checked_at,
    missing: r.missing === 1,
    notes: r.notes,
    tags: r.tag_names ? r.tag_names.split("\u001f") : [],
    contentCount: r.content_count,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function cleanPath(path: string): string {
  const p = path.trim();
  if (!p) throw new ValidationError("O arquivo precisa de um caminho.");
  if (p.length > 2000) throw new ValidationError("Caminho longo demais.");
  return p;
}

function cleanName(name: string): string {
  const n = name.replace(/\s+/g, " ").trim();
  if (!n) throw new ValidationError("Dê um nome ao arquivo.");
  return n.slice(0, 200);
}

export async function listAssets(s: Session, filter: AssetFilter = {}): Promise<Asset[]> {
  const where = ["a.deleted_at IS NULL"];
  const params: (string | number)[] = [];
  if (filter.kind) {
    where.push("a.kind = ?");
    params.push(filter.kind);
  }
  if (filter.missingOnly) where.push("a.missing = 1");
  if (filter.tag) {
    where.push(`EXISTS (SELECT 1 FROM asset_tags at JOIN tags t ON t.id = at.tag_id
      WHERE at.asset_id = a.id AND at.deleted_at IS NULL AND t.name = ? COLLATE NOCASE)`);
    params.push(filter.tag);
  }
  if (filter.contentId) {
    where.push("EXISTS (SELECT 1 FROM content_assets ca WHERE ca.asset_id = a.id AND ca.content_item_id = ? AND ca.deleted_at IS NULL)");
    params.push(filter.contentId);
  }
  const term = filter.search?.trim();
  if (term) {
    where.push(`(fold(a.name) LIKE fold(?) ESCAPE '\\' OR fold(a.notes) LIKE fold(?) ESCAPE '\\' OR fold(a.path) LIKE fold(?) ESCAPE '\\'
      OR EXISTS (SELECT 1 FROM asset_tags at JOIN tags t ON t.id = at.tag_id
        WHERE at.asset_id = a.id AND at.deleted_at IS NULL AND fold(t.name) LIKE fold(?) ESCAPE '\\'))`);
    const p = likePattern(term);
    params.push(p, p, p, p);
  }
  const rows = await s.driver.select<AssetRow>(
    `${SELECT_ASSET} WHERE ${where.join(" AND ")} ORDER BY a.created_at DESC, a.id DESC`,
    params,
  );
  return rows.map(mapAsset);
}

export async function getAsset(s: Session, id: string): Promise<Asset | null> {
  const rows = await s.driver.select<AssetRow>(`${SELECT_ASSET} WHERE a.id = ?`, [id]);
  return rows[0] ? mapAsset(rows[0]) : null;
}

export interface AddResult {
  added: string[];
  /** Paths already in the library: nothing is duplicated. */
  alreadyListed: string[];
}

/** Lists files in the library. A path already listed is skipped, not copied. */
export async function addAssets(s: Session, files: FileFacts[]): Promise<AddResult> {
  const now = s.now();
  const existing = await s.driver.select<{ path: string }>("SELECT path FROM assets WHERE deleted_at IS NULL");
  const seen = new Set(existing.map((r) => r.path.toLowerCase()));
  const out: Statement[] = [];
  const result: AddResult = { added: [], alreadyListed: [] };
  for (const f of files) {
    const path = cleanPath(f.path);
    if (seen.has(path.toLowerCase())) {
      result.alreadyListed.push(path);
      continue;
    }
    seen.add(path.toLowerCase());
    const { id, statement } = assetInsert(s, { ...f, path }, now);
    out.push(statement);
    result.added.push(id);
  }
  if (out.length) await s.driver.batch(out);
  return result;
}

/** One new library entry, for callers that add more to the same transaction. */
export function assetInsert(s: Session, f: FileFacts, now: number, kind?: AssetKind): { id: string; statement: Statement } {
  const path = cleanPath(f.path);
  const id = uuidv7(now);
  const browser = path.startsWith(BROWSER_PATH_PREFIX);
  return {
    id,
    statement: {
      sql: `INSERT INTO assets (id, name, path, kind, ext, size_bytes, modified_at, checked_at, missing,
              created_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        id,
        cleanName(f.name ?? baseName(path)),
        path,
        kind ?? guessKind(path),
        fileExt(path),
        f.sizeBytes ?? null,
        f.modifiedAt ?? null,
        browser || f.exists === undefined ? null : now,
        f.exists === false ? 1 : 0,
        now,
        now,
        s.deviceId,
      ],
    },
  };
}

/** Links a library file to a content, inside a bigger transaction. */
export function linkInsert(s: Session, contentId: string, assetId: string, now: number): Statement {
  return {
    sql: "INSERT INTO content_assets (id, content_item_id, asset_id, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?)",
    params: [uuidv7(now), contentId, assetId, now, now, s.deviceId],
  };
}

export interface AssetPatch {
  name?: string;
  kind?: AssetKind;
  notes?: string;
}

export async function updateAsset(s: Session, id: string, patch: AssetPatch): Promise<void> {
  const sets: string[] = [];
  const params: (string | number)[] = [];
  if (patch.name !== undefined) {
    sets.push("name = ?");
    params.push(cleanName(patch.name));
  }
  if (patch.kind !== undefined) {
    if (!ASSET_KINDS.includes(patch.kind)) throw new ValidationError("Tipo de arquivo desconhecido.");
    sets.push("kind = ?");
    params.push(patch.kind);
  }
  if (patch.notes !== undefined) {
    sets.push("notes = ?");
    params.push(patch.notes.slice(0, 5000));
  }
  if (!sets.length) return;
  const now = s.now();
  await s.driver.batch([
    {
      sql: `UPDATE assets SET ${sets.join(", ")}, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL`,
      params: [...params, now, s.deviceId, id],
    },
  ]);
}

export async function setAssetTags(s: Session, id: string, names: string[]): Promise<void> {
  const now = s.now();
  const wanted = normalizeTags(names);
  const tags = await s.driver.select<{ id: string; name: string }>("SELECT id, name FROM tags WHERE deleted_at IS NULL");
  const byLower = new Map(tags.map((t) => [t.name.toLocaleLowerCase(), t.id]));
  const current = await s.driver.select<{ id: string; tag_id: string }>(
    "SELECT id, tag_id FROM asset_tags WHERE asset_id = ? AND deleted_at IS NULL",
    [id],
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
        sql: "UPDATE asset_tags SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
        params: [now, now, s.deviceId, link.id],
      });
    }
  }
  for (const tagId of wantedIds) {
    if (!currentIds.has(tagId)) {
      out.push({
        sql: "INSERT INTO asset_tags (id, asset_id, tag_id, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?)",
        params: [uuidv7(now), id, tagId, now, now, s.deviceId],
      });
    }
  }
  if (out.length) await s.driver.batch(out);
}

/** Removes the asset from the library (soft delete). The file itself is never touched. */
export async function removeAsset(s: Session, id: string): Promise<number> {
  const now = s.now();
  const tomb = [now, now, s.deviceId, id];
  await s.driver.batch([
    { sql: "UPDATE assets SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL", params: tomb },
    { sql: "UPDATE asset_tags SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE asset_id = ? AND deleted_at IS NULL", params: tomb },
    { sql: "UPDATE content_assets SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE asset_id = ? AND deleted_at IS NULL", params: tomb },
  ]);
  return now;
}

/** Undo of removeAsset: only the links removed with it come back. */
export async function restoreAsset(s: Session, id: string, deletedAt: number): Promise<void> {
  const clash = await s.driver.select<{ n: number }>(
    `SELECT COUNT(*) AS n FROM assets o JOIN assets a ON a.id = ?
     WHERE o.deleted_at IS NULL AND o.id <> a.id AND o.path = a.path COLLATE NOCASE`,
    [id],
  );
  if ((clash[0]?.n ?? 0) > 0) throw new ValidationError("Este arquivo já foi adicionado de novo à biblioteca.");
  const now = s.now();
  const back = [now, s.deviceId, id, deletedAt];
  await s.driver.batch([
    { sql: "UPDATE assets SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at = ?", params: back },
    { sql: "UPDATE asset_tags SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE asset_id = ? AND deleted_at = ?", params: back },
    { sql: "UPDATE content_assets SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE asset_id = ? AND deleted_at = ?", params: back },
  ]);
}

export async function linkAsset(s: Session, contentId: string, assetId: string): Promise<void> {
  const now = s.now();
  const found = await s.driver.select<{ n: number }>(
    "SELECT COUNT(*) AS n FROM content_assets WHERE content_item_id = ? AND asset_id = ? AND deleted_at IS NULL",
    [contentId, assetId],
  );
  if ((found[0]?.n ?? 0) > 0) return;
  await s.driver.batch([linkInsert(s, contentId, assetId, now)]);
}

export async function unlinkAsset(s: Session, contentId: string, assetId: string): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE content_assets SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE content_item_id = ? AND asset_id = ? AND deleted_at IS NULL",
      params: [now, now, s.deviceId, contentId, assetId],
    },
  ]);
}

/** Contents an asset is used in, for the detail panel. */
export async function assetContents(s: Session, assetId: string): Promise<{ id: string; title: string }[]> {
  return s.driver.select<{ id: string; title: string }>(
    `SELECT c.id, c.title FROM content_assets ca JOIN content_items c ON c.id = ca.content_item_id
     WHERE ca.asset_id = ? AND ca.deleted_at IS NULL AND c.deleted_at IS NULL ORDER BY c.title COLLATE NOCASE`,
    [assetId],
  );
}

/**
 * Saves what a check of the files found. Only rows whose facts changed are
 * written, so a routine check does not flood the change log.
 */
export async function recordFileCheck(s: Session, results: (FileFacts & { id: string; exists: boolean })[]): Promise<number> {
  if (!results.length) return 0;
  const ids = results.map((r) => r.id);
  const rows = await s.driver.select<{ id: string; missing: number; size_bytes: number | null; modified_at: number | null }>(
    `SELECT id, missing, size_bytes, modified_at FROM assets WHERE id IN (${placeholders(ids.length)}) AND deleted_at IS NULL`,
    ids,
  );
  const now = s.now();
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out: Statement[] = [];
  for (const r of results) {
    const row = byId.get(r.id);
    if (!row) continue;
    const missing = r.exists ? 0 : 1;
    const size = r.exists ? (r.sizeBytes ?? row.size_bytes) : row.size_bytes;
    const modified = r.exists ? (r.modifiedAt ?? row.modified_at) : row.modified_at;
    if (missing === row.missing && size === row.size_bytes && modified === row.modified_at) continue;
    out.push({
      sql: "UPDATE assets SET missing = ?, size_bytes = ?, modified_at = ?, checked_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
      params: [missing, size, modified, now, now, s.deviceId, r.id],
    });
  }
  if (out.length) await s.driver.batch(out);
  return out.length;
}

/** Points an asset at the file's new place (after it was moved or renamed). */
export async function relocateAsset(s: Session, id: string, facts: FileFacts): Promise<void> {
  const path = cleanPath(facts.path);
  const clash = await s.driver.select<{ n: number }>(
    "SELECT COUNT(*) AS n FROM assets WHERE deleted_at IS NULL AND id <> ? AND path = ? COLLATE NOCASE",
    [id, path],
  );
  if ((clash[0]?.n ?? 0) > 0) throw new ValidationError("Este arquivo já está na biblioteca.");
  const now = s.now();
  await s.driver.batch([
    {
      sql: `UPDATE assets SET path = ?, ext = ?, size_bytes = ?, modified_at = ?, checked_at = ?, missing = 0,
              updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL`,
      params: [path, fileExt(path), facts.sizeBytes ?? null, facts.modifiedAt ?? null, now, now, s.deviceId, id],
    },
  ]);
}

export async function assetTagNames(s: Session): Promise<{ name: string; n: number }[]> {
  return s.driver.select<{ name: string; n: number }>(
    `SELECT t.name, COUNT(at.id) AS n FROM asset_tags at JOIN tags t ON t.id = at.tag_id
     JOIN assets a ON a.id = at.asset_id AND a.deleted_at IS NULL
     WHERE at.deleted_at IS NULL AND t.deleted_at IS NULL GROUP BY t.id ORDER BY n DESC, t.name COLLATE NOCASE`,
  );
}

export interface AssetSummary {
  total: number;
  missing: number;
  bytes: number;
  byKind: Partial<Record<AssetKind, number>>;
}

export async function assetSummary(s: Session): Promise<AssetSummary> {
  const rows = await s.driver.select<{ kind: AssetKind; n: number; missing: number; bytes: number | null }>(
    `SELECT kind, COUNT(*) AS n, SUM(missing) AS missing, SUM(size_bytes) AS bytes
     FROM assets WHERE deleted_at IS NULL GROUP BY kind`,
  );
  const out: AssetSummary = { total: 0, missing: 0, bytes: 0, byKind: {} };
  for (const r of rows) {
    out.total += r.n;
    out.missing += r.missing ?? 0;
    out.bytes += r.bytes ?? 0;
    out.byKind[r.kind] = r.n;
  }
  return out;
}
