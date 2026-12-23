/**
 * Best times to post, per platform and day of the week (local time of the
 * person's audience, which the calendar shows in the person's own time zone).
 *
 * Two sources, never mixed into one number:
 * - Published 2026 studies, built into the app (no network). The calendar
 *   shows only the hours; where they come from is in Settings → Ajuda.
 * - The person's own posts: destinations marked as published in the Publisher,
 *   with the views of an imported report linked to the same content. Shown only
 *   with enough posts, and only as what happened, never as a forecast.
 */
import { zonedParts } from "@/lib/zoned";
import type { Platform } from "./repos/content";
import type { Session } from "./session";

/** Minutes since midnight: [start, end). */
export type Window = readonly [number, number];
/** 0 = Sunday … 6 = Saturday. */
export type Weekly = Readonly<Record<0 | 1 | 2 | 3 | 4 | 5 | 6, readonly Window[]>>;

const h = (from: number, to: number): Window => [from * 60, to * 60];

export interface Study {
  publisher: string;
  title: string;
  published: string;
  sample: string;
  note?: string;
  windows: Weekly;
}

/** Shown in Settings → Ajuda, never next to the calendar. */
export const STUDIES: Record<Platform, Study> = {
  tiktok: {
    publisher: "Sprout Social",
    title: "Best Times to Post on TikTok in 2026",
    published: "março de 2026",
    sample: "quase 2 bilhões de interações em cerca de 307 mil perfis (nov/2025 a fev/2026)",
    note: "Sem janelas fortes no sábado e no domingo.",
    windows: { 0: [], 1: [h(15, 17)], 2: [h(14, 18)], 3: [h(13, 20)], 4: [h(13, 17)], 5: [h(15, 17)], 6: [] },
  },
  instagram: {
    publisher: "Sprout Social",
    title: "Best Times to Post on Instagram in 2026",
    published: "2026",
    sample: "a mesma base de quase 2 bilhões de interações em cerca de 307 mil perfis",
    note: "Sexta, sábado e domingo sem janela forte; de madrugada (3h às 7h), o pior horário.",
    windows: { 0: [], 1: [h(14, 16)], 2: [h(13, 19)], 3: [h(12, 21)], 4: [h(12, 14)], 5: [], 6: [] },
  },
  youtube: {
    publisher: "Buffer",
    title: "Best Time to Post on YouTube (2026)",
    published: "julho de 2026",
    sample: "cerca de 1,8 milhão de vídeos",
    note: "Vídeos longos: domingo, segunda e terça de manhã (melhor horário: domingo, 10h). Shorts: sexta no fim da tarde (16h às 19h).",
    windows: { 0: [h(8, 11)], 1: [h(8, 11)], 2: [h(8, 11)], 3: [], 4: [], 5: [h(16, 19)], 6: [] },
  },
};

export const studyWindows = (p: Platform): Weekly => STUDIES[p].windows;

/** "14h–18h" */
export function windowLabel([from, to]: Window): string {
  const f = (m: number) => `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, "0") : ""}`;
  return `${f(from)}–${f(to)}`;
}

// ─── The person's own posts ──────────────────────────────────────────────

/** Two-hour blocks, so a handful of posts can still agree on a time. */
const BLOCK = 120;
/** Fewer published posts with views than this, and nothing is shown. */
export const MIN_POSTS = 5;
/** A block needs at least this many posts to count. */
const MIN_PER_BLOCK = 2;

export interface PostedView {
  /** When it went out (UTC ms). */
  at: number;
  views: number;
}

export interface OwnBest {
  weekday: number;
  window: Window;
  posts: number;
  avgViews: number;
}

/** The blocks where the person's posts had the most views on average (top 3). */
export function rankOwnTimes(posts: PostedView[], tz: string): OwnBest[] {
  if (posts.length < MIN_POSTS) return [];
  const blocks = new Map<string, { weekday: number; start: number; n: number; sum: number }>();
  for (const p of posts) {
    const w = zonedParts(p.at, tz);
    const weekday = new Date(Date.UTC(w.year, w.month - 1, w.day)).getUTCDay();
    const start = Math.floor((w.hour * 60 + w.minute) / BLOCK) * BLOCK;
    const key = `${weekday}-${start}`;
    const b = blocks.get(key) ?? { weekday, start, n: 0, sum: 0 };
    b.n += 1;
    b.sum += p.views;
    blocks.set(key, b);
  }
  return [...blocks.values()]
    .filter((b) => b.n >= MIN_PER_BLOCK)
    .map((b) => ({ weekday: b.weekday, window: [b.start, b.start + BLOCK] as Window, posts: b.n, avgViews: Math.round(b.sum / b.n) }))
    .sort((a, b) => b.avgViews - a.avgViews || b.posts - a.posts)
    .slice(0, 3);
}

/**
 * Published destinations of this platform, with the most views an imported
 * report gives for the same content on the same platform. The time is the
 * scheduled time when there is one (when it was meant to go out), else when it
 * was marked as published.
 */
export async function ownPostedViews(s: Session, platform: Platform): Promise<PostedView[]> {
  const rows = await s.driver.select<{ at: number; views: number }>(
    `SELECT COALESCE(t.scheduled_at, t.published_at) AS at, MAX(r.views) AS views
       FROM publication_targets t
       JOIN publications p ON p.id = t.publication_id AND p.deleted_at IS NULL
       JOIN analytics_rows r ON r.content_item_id = p.content_item_id AND r.platform = t.platform
                            AND r.deleted_at IS NULL AND r.views IS NOT NULL
      WHERE t.deleted_at IS NULL AND t.status = 'published' AND t.platform = ?
        AND COALESCE(t.scheduled_at, t.published_at) IS NOT NULL
      GROUP BY t.id`,
    [platform],
  );
  return rows.map((r) => ({ at: Number(r.at), views: Number(r.views) }));
}

export async function ownBestTimes(s: Session, platform: Platform): Promise<{ best: OwnBest[]; posts: number }> {
  const posts = await ownPostedViews(s, platform);
  return { best: rankOwnTimes(posts, s.tz()), posts: posts.length };
}
