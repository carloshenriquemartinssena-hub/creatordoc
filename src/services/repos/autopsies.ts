import { uuidv7 } from "@/lib/ids";
import { normalize, type RetentionPoint } from "../desflopa/curve";
import { diagnose, summary, type AiReading, type Confidence, type Factor, type HitVideo, type PlatformMetrics, FACTOR_LABEL } from "../desflopa/diagnose";
import { parseMeasurements, type Measurements } from "../desflopa/measure";
import type { SqlValue } from "../db/types";
import { ValidationError, type Session } from "../session";
import { PLATFORMS, type Platform } from "./content";

/**
 * Desflopa: saved Autópsias (docs/adr/0021). Like every entity: soft delete,
 * version, device id, synced. The video and the screenshots are never stored;
 * only the measurements taken from them and what the creator typed.
 */

export interface Autopsy {
  id: string;
  title: string;
  platform: Platform | null;
  intention: string;
  postedAt: string;
  caption: string;
  script: string;
  videoName: string;
  measurements: Measurements | null;
  metrics: PlatformMetrics;
  retention: RetentionPoint[];
  hit: HitVideo | null;
  ai: AiReading | null;
  newScript: string;
  contentId: string | null;
  experimentId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface AutopsyListItem {
  id: string;
  title: string;
  platform: Platform | null;
  videoName: string;
  thumb: string;
  headline: string;
  updatedAt: number;
}

interface Row {
  id: string;
  title: string;
  platform: string | null;
  intention: string;
  posted_at: string;
  caption: string;
  script: string;
  video_name: string;
  measurements: string;
  metrics: string;
  retention: string;
  hit: string;
  ai: string;
  new_script: string;
  content_id: string | null;
  experiment_id: string | null;
  created_at: number;
  updated_at: number;
}

export const MAX_TEXT = 20_000;
const MAX_MEASUREMENTS = 3_000_000;

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);

export function parseMetrics(v: unknown): PlatformMetrics {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const src = o.sources && typeof o.sources === "object" ? (o.sources as Record<string, unknown>) : null;
  const out: PlatformMetrics = {};
  for (const k of ["views", "avgWatchSeconds", "completionPct", "likes", "comments", "shares", "saves"] as const) {
    const n = num(o[k]);
    if (n !== undefined) out[k] = k === "completionPct" ? Math.min(100, n) : n;
  }
  if (src) {
    const s: NonNullable<PlatformMetrics["sources"]> = {};
    for (const k of ["fyp", "profile", "following", "search"] as const) {
      const n = num(src[k]);
      if (n !== undefined) s[k] = Math.min(100, n);
    }
    if (Object.keys(s).length) out.sources = s;
  }
  return out;
}

function parseRetention(v: unknown): RetentionPoint[] {
  if (!Array.isArray(v)) return [];
  return normalize(v.filter((p): p is RetentionPoint => !!p && typeof p.t === "number" && typeof p.pct === "number").slice(0, 400));
}

const FACTORS = Object.keys(FACTOR_LABEL) as Factor[];
const CONFIDENCES: Confidence[] = ["alta", "média", "baixa"];

function parseAi(v: unknown): AiReading | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.model !== "string" || !Array.isArray(o.causes)) return null;
  return {
    provider: typeof o.provider === "string" ? o.provider : "",
    model: o.model,
    at: typeof o.at === "number" ? o.at : 0,
    script: typeof o.script === "string" ? o.script : "",
    captionLine: typeof o.captionLine === "string" ? o.captionLine : "",
    causes: o.causes
      .filter((c): c is Record<string, unknown> => !!c && typeof c === "object")
      .map((c) => ({
        factor: FACTORS.includes(c.factor as Factor) ? (c.factor as Factor) : "script",
        title: String(c.title ?? "").slice(0, 200),
        from: typeof c.from === "number" ? c.from : null,
        to: typeof c.to === "number" ? c.to : null,
        evidence: String(c.evidence ?? "").slice(0, 600),
        confidence: CONFIDENCES.includes(c.confidence as Confidence) ? (c.confidence as Confidence) : "baixa",
        fix: String(c.fix ?? "").slice(0, 600),
      }))
      .filter((c) => c.title),
  };
}

function parseHit(v: unknown): HitVideo | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.name !== "string" || !o.name) return null;
  return {
    name: o.name,
    measurements: o.measurements ? parseMeasurements(JSON.stringify(o.measurements)) : null,
    metrics: parseMetrics(o.metrics),
    retention: parseRetention(o.retention),
  };
}

function json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function fromRow(r: Row): Autopsy {
  return {
    id: r.id,
    title: r.title,
    platform: PLATFORMS.includes(r.platform as Platform) ? (r.platform as Platform) : null,
    intention: r.intention,
    postedAt: r.posted_at,
    caption: r.caption,
    script: r.script,
    videoName: r.video_name,
    measurements: parseMeasurements(r.measurements),
    metrics: parseMetrics(json(r.metrics)),
    retention: parseRetention(json(r.retention)),
    hit: parseHit(json(r.hit)),
    ai: parseAi(json(r.ai)),
    newScript: r.new_script,
    contentId: r.content_id,
    experimentId: r.experiment_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/** The one-line conclusion and preview frame shown in the list. */
function listFields(a: Pick<Autopsy, "measurements" | "retention" | "metrics" | "script" | "hit" | "ai">): { headline: string; thumb: string } {
  const previews = a.measurements?.previews ?? [];
  const thumb = (previews.find((p) => p.t >= 1) ?? previews[0])?.src ?? "";
  return { headline: summary(diagnose({ ...a, measurements: a.measurements })), thumb };
}

export async function listAutopsies(s: Session): Promise<AutopsyListItem[]> {
  const rows = await s.driver.select<{ id: string; title: string; platform: string | null; video_name: string; thumb: string; headline: string; updated_at: number }>(
    `SELECT id, title, platform, video_name, thumb, headline, updated_at FROM autopsies WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 300`,
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title || r.video_name || "Autópsia",
    platform: PLATFORMS.includes(r.platform as Platform) ? (r.platform as Platform) : null,
    videoName: r.video_name,
    thumb: r.thumb,
    headline: r.headline,
    updatedAt: r.updated_at,
  }));
}

export async function getAutopsy(s: Session, id: string): Promise<Autopsy | null> {
  const [row] = await s.driver.select<Row>(`SELECT * FROM autopsies WHERE id = ? AND deleted_at IS NULL`, [id]);
  return row ? fromRow(row) : null;
}

/** "meu video final.mp4" → "meu video final". */
export function titleFromFile(name: string): string {
  return name.replace(/\.[a-z0-9]{2,4}$/i, "").replace(/[_]+/g, " ").trim().slice(0, 120) || "Autópsia";
}

function checkMeasurements(m: Measurements | null): string {
  const text = JSON.stringify(m ?? {});
  if (text.length > MAX_MEASUREMENTS) throw new ValidationError("As medições deste vídeo ficaram grandes demais para guardar.");
  return text;
}

export async function createAutopsy(s: Session, input: { videoName: string; measurements: Measurements; platform?: Platform | null; title?: string }): Promise<string> {
  const now = s.now();
  const id = uuidv7(now);
  const fields = listFields({ measurements: input.measurements, retention: [], metrics: {}, script: "", hit: null, ai: null });
  await s.driver.batch([
    {
      sql: `INSERT INTO autopsies (id, title, platform, video_name, measurements, thumb, headline, created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [id, (input.title ?? titleFromFile(input.videoName)).slice(0, 200), input.platform ?? null, input.videoName.slice(0, 300), checkMeasurements(input.measurements), fields.thumb, fields.headline, now, now, s.deviceId],
    },
  ]);
  return id;
}

export type AutopsyPatch = Partial<
  Pick<Autopsy, "title" | "platform" | "intention" | "postedAt" | "caption" | "script" | "videoName" | "measurements" | "metrics" | "retention" | "hit" | "ai" | "newScript" | "contentId" | "experimentId">
>;

const TEXT: Partial<Record<keyof AutopsyPatch, string>> = {
  title: "title",
  intention: "intention",
  postedAt: "posted_at",
  caption: "caption",
  script: "script",
  videoName: "video_name",
  newScript: "new_script",
};

export async function updateAutopsy(s: Session, id: string, patch: AutopsyPatch): Promise<void> {
  const current = await getAutopsy(s, id);
  if (!current) throw new ValidationError("Essa Autópsia não existe mais.");
  const sets: string[] = [];
  const params: SqlValue[] = [];
  const set = (col: string, v: SqlValue) => {
    sets.push(`${col} = ?`);
    params.push(v);
  };
  for (const [key, col] of Object.entries(TEXT) as [keyof AutopsyPatch, string][]) {
    const v = patch[key];
    if (v === undefined) continue;
    const text = String(v);
    if (text.length > MAX_TEXT) throw new ValidationError("Texto longo demais.");
    set(col, key === "title" ? text.trim().slice(0, 200) || "Autópsia" : text);
  }
  if (patch.platform !== undefined) set("platform", patch.platform && PLATFORMS.includes(patch.platform) ? patch.platform : null);
  if (patch.measurements !== undefined) set("measurements", checkMeasurements(patch.measurements));
  if (patch.metrics !== undefined) set("metrics", JSON.stringify(parseMetrics(patch.metrics)));
  if (patch.retention !== undefined) set("retention", JSON.stringify(parseRetention(patch.retention)));
  if (patch.hit !== undefined) {
    const text = JSON.stringify(patch.hit ? parseHit(patch.hit) ?? {} : {});
    if (text.length > MAX_MEASUREMENTS) throw new ValidationError("As medições do vídeo que deu certo ficaram grandes demais para guardar.");
    set("hit", text);
  }
  if (patch.ai !== undefined) set("ai", JSON.stringify(patch.ai ? parseAi(patch.ai) ?? {} : {}));
  if (patch.contentId !== undefined) set("content_id", patch.contentId);
  if (patch.experimentId !== undefined) set("experiment_id", patch.experimentId);
  if (!sets.length) return;

  const merged = { ...current, ...patch };
  const fields = listFields({
    measurements: merged.measurements,
    retention: parseRetention(merged.retention),
    metrics: parseMetrics(merged.metrics),
    script: merged.script,
    hit: merged.hit ? parseHit(merged.hit) : null,
    ai: merged.ai ? parseAi(merged.ai) : null,
  });
  set("thumb", fields.thumb);
  set("headline", fields.headline);
  const now = s.now();
  await s.driver.batch([
    {
      sql: `UPDATE autopsies SET ${sets.join(", ")}, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL`,
      params: [...params, now, s.deviceId, id],
    },
  ]);
}

export async function deleteAutopsy(s: Session, id: string): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    { sql: "UPDATE autopsies SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL", params: [now, now, s.deviceId, id] },
  ]);
}

export async function restoreAutopsy(s: Session, id: string): Promise<void> {
  const now = s.now();
  await s.driver.batch([{ sql: "UPDATE autopsies SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?", params: [now, s.deviceId, id] }]);
}

/** Videos that worked, from earlier Autópsias: the personal ruler can be reused. */
export async function listHits(s: Session, exceptId?: string): Promise<HitVideo[]> {
  const rows = await s.driver.select<{ hit: string }>(`SELECT hit FROM autopsies WHERE deleted_at IS NULL AND hit <> '{}' AND id <> ? ORDER BY updated_at DESC LIMIT 50`, [exceptId ?? ""]);
  const seen = new Set<string>();
  const out: HitVideo[] = [];
  for (const r of rows) {
    const h = parseHit(json(r.hit));
    if (h && !seen.has(h.name)) {
      seen.add(h.name);
      out.push(h);
    }
  }
  return out;
}
