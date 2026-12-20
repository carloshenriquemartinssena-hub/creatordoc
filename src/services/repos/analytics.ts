/**
 * Creator Analytics, first stage (ADR 0015): numbers come only from the
 * reports the person exports from YouTube Studio, TikTok Studio or Meta and
 * imports here. Nothing is fetched and nothing is estimated: a metric the
 * report does not have stays empty and is shown as such.
 */
import { uuidv7 } from "@/lib/ids";
import { zonedDate } from "@/lib/zoned";
import { dateOrder, parseDay, parseNumber } from "../analytics/csv";
import { fold } from "../db/fold";
import type { Statement } from "../db/types";
import { ValidationError, type Session } from "../session";
import { PLATFORMS, type Platform } from "./content";

export const METRICS = ["views", "likes", "comments", "shares", "saves", "followers", "watchMinutes"] as const;
export type Metric = (typeof METRICS)[number];
export const FIELDS = ["day", "title", "externalId", ...METRICS] as const;
export type Field = (typeof FIELDS)[number];

export const FIELD_LABEL: Record<Field, string> = {
  day: "Data",
  title: "Título",
  externalId: "ID ou link",
  views: "Visualizações",
  likes: "Curtidas",
  comments: "Comentários",
  shares: "Compartilhamentos",
  saves: "Salvamentos",
  followers: "Novos seguidores",
  watchMinutes: "Tempo assistido",
};

/**
 * Column names as the three platforms write them, in Portuguese and English,
 * folded (no accents, lower case). The first match wins, in this order.
 */
const SYNONYMS: Record<Field, string[]> = {
  // Publish time first: Meta's post report also has a "Date" column that says "Lifetime".
  day: ["video publish time", "publish time", "horario de publicacao do video", "horario de publicacao", "data de publicacao", "publish date", "date posted", "posted", "date", "data", "dia"],
  title: ["video title", "titulo do video", "title", "titulo", "post title", "description", "descricao", "legenda", "caption", "video description"],
  externalId: ["content", "conteudo", "video id", "id do video", "post id", "id da publicacao", "permalink", "link", "url", "video link"],
  views: ["views", "visualizacoes", "video views", "visualizacoes do video", "plays", "reproducoes"],
  likes: ["likes", "curtidas", "marcacoes gostei", "gostei"],
  comments: ["comments", "comentarios", "comments added", "comentarios adicionados"],
  shares: ["shares", "compartilhamentos"],
  saves: ["saves", "salvamentos", "salvos", "favorites", "favoritos"],
  followers: ["subscribers", "inscritos", "subscribers gained", "inscritos ganhos", "followers", "seguidores", "new followers", "novos seguidores", "follows"],
  watchMinutes: ["watch time (hours)", "tempo de exibicao (horas)", "watch time (minutes)", "tempo de exibicao (minutos)", "total play time", "tempo total de reproducao"],
};

export type Mapping = Partial<Record<Field, number>>;

/** Which column feeds each field, by header name. Unknown columns are left out. */
export function guessMapping(headers: string[]): Mapping {
  const folded = headers.map((h) => fold(h).replace(/\s+/g, " ").trim());
  const used = new Set<number>();
  const map: Mapping = {};
  for (const field of FIELDS) {
    for (const name of SYNONYMS[field]) {
      const i = folded.findIndex((h, idx) => !used.has(idx) && h === name);
      if (i >= 0) {
        map[field] = i;
        used.add(i);
        break;
      }
    }
  }
  return map;
}

/** Watch time columns in hours are stored as minutes. */
function watchFactor(header: string | undefined): number {
  return header && /hora|hour/.test(fold(header)) ? 60 : 1;
}

export interface ParsedRow {
  day: string | null;
  title: string;
  externalId: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  followers: number | null;
  watchMinutes: number | null;
}

export interface Preview {
  rows: ParsedRow[];
  kind: "posts" | "daily";
  from: string | null;
  to: string | null;
  skipped: number;
}

/**
 * The rows the import would keep. A "Total" row and rows with no metric are
 * skipped; a file with dates and no titles is a day-by-day report.
 */
export function previewRows(table: string[][], map: Mapping, today: string): Preview {
  const [header = [], ...body] = table;
  const factor = watchFactor(map.watchMinutes !== undefined ? header[map.watchMinutes] : undefined);
  const cell = (r: string[], f: Field) => (map[f] === undefined ? "" : (r[map[f]!] ?? ""));
  const num = (r: string[], f: Field) => (map[f] === undefined ? null : parseNumber(cell(r, f)));
  const order = dateOrder(body.map((r) => cell(r, "day")));
  const rows: ParsedRow[] = [];
  let skipped = 0;
  for (const r of body) {
    if (/^(total|totais|totals)$/.test(fold(r[0] ?? ""))) {
      skipped++;
      continue;
    }
    const watch = num(r, "watchMinutes");
    const row: ParsedRow = {
      day: map.day === undefined ? null : parseDay(cell(r, "day"), today, order),
      title: cell(r, "title").slice(0, 300),
      externalId: cell(r, "externalId").slice(0, 300),
      views: num(r, "views"),
      likes: num(r, "likes"),
      comments: num(r, "comments"),
      shares: num(r, "shares"),
      saves: num(r, "saves"),
      followers: num(r, "followers"),
      watchMinutes: watch == null ? null : Math.round(watch * factor * 10) / 10,
    };
    if (METRICS.every((m) => row[m] == null)) {
      skipped++;
      continue;
    }
    rows.push(row);
  }
  const days = rows.map((r) => r.day).filter((d): d is string => !!d).sort();
  const kind = map.day !== undefined && map.title === undefined && map.externalId === undefined ? "daily" : "posts";
  return { rows, kind, from: days[0] ?? null, to: days[days.length - 1] ?? null, skipped };
}

export const MAX_ROWS = 20_000;

export async function importReport(
  s: Session,
  input: { platform: Platform; fileName: string; headers: string[]; map: Mapping; preview: Preview },
): Promise<string> {
  if (!PLATFORMS.includes(input.platform)) throw new ValidationError("Escolha a rede do relatório.");
  const { preview } = input;
  if (!preview.rows.length) throw new ValidationError("Nenhuma linha com números neste arquivo.");
  if (preview.rows.length > MAX_ROWS) throw new ValidationError(`O arquivo tem mais de ${MAX_ROWS} linhas; exporte um período menor.`);
  const now = s.now();
  const id = uuidv7(now);
  const columns = Object.fromEntries(Object.entries(input.map).map(([f, i]) => [f, input.headers[i as number] ?? ""]));

  // Link posts to contents with the same title, so a content shows its numbers.
  const contents = await s.driver.select<{ id: string; title: string }>("SELECT id, title FROM content_items WHERE deleted_at IS NULL");
  const byTitle = new Map(contents.map((c) => [fold(c.title).trim(), c.id]));

  const stmts: Statement[] = [
    {
      sql: `INSERT INTO analytics_imports (id, platform, file_name, kind, period_from, period_to, row_count, columns, created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [id, input.platform, input.fileName.slice(0, 200), preview.kind, preview.from, preview.to, preview.rows.length, JSON.stringify(columns), now, now, s.deviceId],
    },
  ];
  for (const r of preview.rows) {
    const contentId = r.title ? (byTitle.get(fold(r.title).trim()) ?? null) : null;
    stmts.push({
      sql: `INSERT INTO analytics_rows (id, import_id, platform, external_id, title, day, views, likes, comments, shares, saves, followers, watch_minutes, content_item_id, created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        uuidv7(now),
        id,
        input.platform,
        r.externalId,
        r.title,
        r.day,
        r.views == null ? null : Math.round(r.views),
        r.likes == null ? null : Math.round(r.likes),
        r.comments == null ? null : Math.round(r.comments),
        r.shares == null ? null : Math.round(r.shares),
        r.saves == null ? null : Math.round(r.saves),
        r.followers == null ? null : Math.round(r.followers),
        r.watchMinutes,
        contentId,
        now,
        now,
        s.deviceId,
      ],
    });
  }
  await s.driver.batch(stmts);
  return id;
}

export interface ImportInfo {
  id: string;
  platform: Platform;
  fileName: string;
  kind: "posts" | "daily";
  from: string | null;
  to: string | null;
  rowCount: number;
  createdAt: number;
}

export async function listImports(s: Session): Promise<ImportInfo[]> {
  const rows = await s.driver.select<{
    id: string;
    platform: Platform;
    file_name: string;
    kind: "posts" | "daily";
    period_from: string | null;
    period_to: string | null;
    row_count: number;
    created_at: number;
  }>("SELECT * FROM analytics_imports WHERE deleted_at IS NULL ORDER BY created_at DESC");
  return rows.map((r) => ({
    id: r.id,
    platform: r.platform,
    fileName: r.file_name,
    kind: r.kind,
    from: r.period_from,
    to: r.period_to,
    rowCount: r.row_count,
    createdAt: r.created_at,
  }));
}

export async function removeImport(s: Session, id: string): Promise<number> {
  const now = s.now();
  await s.driver.batch([
    { sql: "UPDATE analytics_imports SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL", params: [now, now, s.deviceId, id] },
    { sql: "UPDATE analytics_rows SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE import_id = ? AND deleted_at IS NULL", params: [now, now, s.deviceId, id] },
  ]);
  return now;
}

export async function restoreImport(s: Session, id: string, deletedAt: number): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    { sql: "UPDATE analytics_imports SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at = ?", params: [now, s.deviceId, id, deletedAt] },
    { sql: "UPDATE analytics_rows SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE import_id = ? AND deleted_at = ?", params: [now, s.deviceId, id, deletedAt] },
  ]);
}

// ─── The dashboard ───────────────────────────────────────────────────────────

export type Totals = Record<Metric, number | null>;

export interface TopPost {
  platform: Platform;
  title: string;
  externalId: string;
  day: string | null;
  views: number;
  /** (likes + comments + shares + saves) / views, when the report has them. */
  engagement: number | null;
  contentItemId: string | null;
}

export interface Summary {
  totals: Totals;
  byPlatform: { platform: Platform; views: number; posts: number }[];
  /** Views per week (Sunday or Monday start), oldest first. */
  weeks: { start: string; views: Record<Platform, number> }[];
  top: TopPost[];
  /** What the numbers stand on, for an honest footnote. */
  basis: { imports: number; posts: number; days: number; from: string | null; to: string | null };
}

interface Row {
  platform: Platform;
  kind: "posts" | "daily";
  title: string;
  external_id: string;
  day: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  followers: number | null;
  watch_minutes: number | null;
  content_item_id: string | null;
}

const COLUMN: Record<Metric, keyof Row> = {
  views: "views",
  likes: "likes",
  comments: "comments",
  shares: "shares",
  saves: "saves",
  followers: "followers",
  watchMinutes: "watch_minutes",
};

function weekStart(day: string, weekStartsOn: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  const back = (d.getUTCDay() - weekStartsOn + 7) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

/**
 * Totals and charts. Day-by-day reports win over per-post ones for totals of
 * the same network (a post list would count the same views again); networks
 * with only post lists use the sum of their posts.
 */
export async function analyticsSummary(
  s: Session,
  opts: { platform?: Platform | null; weekStartsOn?: number; weeks?: number } = {},
): Promise<Summary> {
  const rows = await s.driver.select<Row>(
    `SELECT r.platform, i.kind, r.title, r.external_id, r.day, r.views, r.likes, r.comments, r.shares, r.saves, r.followers, r.watch_minutes, r.content_item_id
       FROM analytics_rows r JOIN analytics_imports i ON i.id = r.import_id
      WHERE r.deleted_at IS NULL AND i.deleted_at IS NULL ${opts.platform ? "AND r.platform = ?" : ""}`,
    opts.platform ? [opts.platform] : [],
  );
  const imports = (await s.driver.select<{ n: number }>(
    `SELECT COUNT(*) AS n FROM analytics_imports WHERE deleted_at IS NULL ${opts.platform ? "AND platform = ?" : ""}`,
    opts.platform ? [opts.platform] : [],
  ))[0]!.n;

  const hasDaily = new Set(rows.filter((r) => r.kind === "daily").map((r) => r.platform));
  const forTotals = rows.filter((r) => (hasDaily.has(r.platform) ? r.kind === "daily" : true));

  // The same post or day imported twice counts once: the latest file wins.
  const dedupe = (list: Row[]) => {
    const seen = new Map<string, Row>();
    for (const r of list) {
      const key = r.kind === "daily" ? `${r.platform}|d|${r.day}` : `${r.platform}|p|${r.external_id || fold(r.title)}|${r.external_id ? "" : r.day}`;
      seen.set(key, r);
    }
    return [...seen.values()];
  };
  const counted = dedupe(forTotals);
  const posts = dedupe(rows.filter((r) => r.kind === "posts"));

  const totals = Object.fromEntries(
    METRICS.map((m) => {
      const values = counted.map((r) => r[COLUMN[m]] as number | null).filter((v): v is number => v != null);
      return [m, values.length ? values.reduce((a, b) => a + b, 0) : null];
    }),
  ) as Totals;

  const byPlatform = PLATFORMS.map((platform) => ({
    platform,
    views: counted.filter((r) => r.platform === platform).reduce((a, r) => a + (r.views ?? 0), 0),
    posts: posts.filter((r) => r.platform === platform).length,
  })).filter((p) => p.views > 0 || p.posts > 0);

  const wso = opts.weekStartsOn ?? 0;
  const byWeek = new Map<string, Record<Platform, number>>();
  for (const r of counted) {
    if (!r.day || r.views == null) continue;
    const w = weekStart(r.day, wso);
    const slot = byWeek.get(w) ?? { youtube: 0, tiktok: 0, instagram: 0 };
    slot[r.platform] += r.views;
    byWeek.set(w, slot);
  }
  const lastDay = counted.map((r) => r.day).filter((d): d is string => !!d).sort().pop() ?? zonedDate(s.now(), s.tz());
  const n = opts.weeks ?? 12;
  const weeks: Summary["weeks"] = [];
  const end = new Date(`${weekStart(lastDay, wso)}T00:00:00Z`);
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(end);
    d.setUTCDate(d.getUTCDate() - i * 7);
    const start = d.toISOString().slice(0, 10);
    weeks.push({ start, views: byWeek.get(start) ?? { youtube: 0, tiktok: 0, instagram: 0 } });
  }

  const top = posts
    .filter((r) => (r.views ?? 0) > 0)
    .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
    .slice(0, 8)
    .map((r) => {
      const parts = [r.likes, r.comments, r.shares, r.saves].filter((v): v is number => v != null);
      return {
        platform: r.platform,
        title: r.title || r.external_id || "Sem título",
        externalId: r.external_id,
        day: r.day,
        views: r.views!,
        engagement: parts.length ? parts.reduce((a, b) => a + b, 0) / r.views! : null,
        contentItemId: r.content_item_id,
      };
    });

  const days = counted.map((r) => r.day).filter((d): d is string => !!d).sort();
  return {
    totals,
    byPlatform,
    weeks,
    top,
    basis: { imports, posts: posts.length, days: new Set(counted.filter((r) => r.kind === "daily").map((r) => `${r.platform}${r.day}`)).size, from: days[0] ?? null, to: days[days.length - 1] ?? null },
  };
}
