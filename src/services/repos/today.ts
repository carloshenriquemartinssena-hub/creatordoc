/**
 * Data of the "Hoje" screen (0.11): the week toward the person's goal, how the
 * last Creator Preflight went compared with the one before, an idea left in
 * the IdeaVault and when today's best posting window opens. Everything comes
 * from what is already in the database; nothing is estimated or invented.
 */
import { addDays, localDate, parseLocalDate } from "@/lib/time";
import type { Window } from "../bestTimes";
import type { Session } from "../session";

// ─── The week ─────────────────────────────────────────────────────────────

export interface WeekDay {
  date: string;
  /** Something was published (marked as published) that day. */
  published: number;
  /** Any activity at all: an idea, a stage change, a work session. */
  active: boolean;
  isToday: boolean;
  future: boolean;
}

export interface WeekProgress {
  days: WeekDay[];
  published: number;
  goal: number;
}

/** First day of the week that contains `today`. */
export function weekStart(today: string, weekStartsOn: 0 | 1): string {
  const d = parseLocalDate(today);
  const back = (d.getDay() - weekStartsOn + 7) % 7;
  return localDate(addDays(d, -back));
}

/** Pure: builds the 7 days from per-day counts. */
export function buildWeek(
  today: string,
  weekStartsOn: 0 | 1,
  counts: { date: string; published: number; any: number }[],
  goal: number,
): WeekProgress {
  const start = parseLocalDate(weekStart(today, weekStartsOn));
  const by = new Map(counts.map((c) => [c.date, c]));
  const days: WeekDay[] = [];
  for (let i = 0; i < 7; i++) {
    const date = localDate(addDays(start, i));
    const c = by.get(date);
    days.push({ date, published: c?.published ?? 0, active: (c?.any ?? 0) > 0, isToday: date === today, future: date > today });
  }
  return { days, published: days.reduce((n, d) => n + d.published, 0), goal };
}

export async function weekProgress(s: Session, weekStartsOn: 0 | 1, goal: number): Promise<WeekProgress> {
  const today = localDate(s.now());
  const from = weekStart(today, weekStartsOn);
  const to = localDate(addDays(parseLocalDate(from), 6));
  const rows = await s.driver.select<{ date: string; published: number; any: number }>(
    `SELECT date, SUM(published) AS published, SUM(n) AS any FROM (
       SELECT local_date AS date, SUM(type = 'content_published') AS published, COUNT(*) AS n
       FROM activities WHERE deleted_at IS NULL AND local_date BETWEEN ? AND ? GROUP BY local_date
       UNION ALL
       SELECT local_date, 0, COUNT(*) FROM work_sessions
       WHERE deleted_at IS NULL AND local_date BETWEEN ? AND ? GROUP BY local_date
     ) GROUP BY date`,
    [from, to, from, to],
  );
  return buildWeek(today, weekStartsOn, rows, goal);
}

// ─── Creator Preflight ────────────────────────────────────────────────────

export interface PreflightPulse {
  reviewId: string;
  title: string;
  /** Points found in the latest analysis, and how many were already handled. */
  total: number;
  handled: number;
  /** Objective problems now and in the analysis before (null: first analysis). */
  problems: number;
  problemsBefore: number | null;
  lastRunAt: number;
}

/** The most recently analysed review. */
export async function preflightPulse(s: Session): Promise<PreflightPulse | null> {
  const runs = await s.driver.select<{ run_id: string; review_id: string; number: number; created_at: number; title: string }>(
    `SELECT u.id AS run_id, u.review_id, u.number, u.created_at, r.title
     FROM preflight_runs u JOIN preflight_reviews r ON r.id = u.review_id AND r.deleted_at IS NULL
     WHERE u.deleted_at IS NULL ORDER BY u.created_at DESC, u.number DESC LIMIT 1`,
  );
  const last = runs[0];
  if (!last) return null;
  const counts = await s.driver.select<{ run_id: string; total: number; handled: number; problems: number }>(
    `SELECT f.run_id, COUNT(*) AS total, SUM(f.state <> 'open') AS handled, SUM(f.kind = 'objective') AS problems
     FROM preflight_findings f JOIN preflight_runs u ON u.id = f.run_id
     WHERE f.deleted_at IS NULL AND f.review_id = ? AND u.number IN (?, ?) GROUP BY f.run_id`,
    [last.review_id, last.number, last.number - 1],
  );
  const before = await s.driver.select<{ id: string }>(
    `SELECT id FROM preflight_runs WHERE review_id = ? AND number = ? AND deleted_at IS NULL`,
    [last.review_id, last.number - 1],
  );
  const now = counts.find((c) => c.run_id === last.run_id);
  const prev = before[0] ? counts.find((c) => c.run_id === before[0]!.id) : undefined;
  return {
    reviewId: last.review_id,
    title: last.title,
    total: now?.total ?? 0,
    handled: now?.handled ?? 0,
    problems: now?.problems ?? 0,
    problemsBefore: before[0] ? (prev?.problems ?? 0) : null,
    lastRunAt: last.created_at,
  };
}

// ─── An idea waiting in the IdeaVault ─────────────────────────────────────

export const FORGOTTEN_AFTER_DAYS = 7;

export interface WaitingIdea {
  id: string;
  title: string;
  days: number;
  favorite: boolean;
}

/**
 * An idea not turned into content and untouched for a week: favorites first,
 * then approved ones, then the one waiting longest. It changes each day, so
 * the same idea does not stay on the screen forever.
 */
export async function waitingIdea(s: Session): Promise<WaitingIdea | null> {
  const now = s.now();
  const limit = now - FORGOTTEN_AFTER_DAYS * 86_400_000;
  const rows = await s.driver.select<{ id: string; title: string; updated_at: number; is_favorite: number }>(
    `SELECT id, title, updated_at, is_favorite FROM ideas
     WHERE deleted_at IS NULL AND content_item_id IS NULL AND status IN ('new', 'reviewing', 'approved') AND updated_at <= ?
     ORDER BY is_favorite DESC, status = 'approved' DESC, updated_at ASC LIMIT 5`,
    [limit],
  );
  if (!rows.length) return null;
  const day = Math.floor(parseLocalDate(localDate(now)).getTime() / 86_400_000);
  const r = rows[day % rows.length]!;
  return { id: r.id, title: r.title, days: Math.floor((now - r.updated_at) / 86_400_000), favorite: r.is_favorite === 1 };
}

// ─── Today's best window ──────────────────────────────────────────────────

export type WindowStatus =
  | { kind: "soon"; window: Window; inMinutes: number }
  | { kind: "open"; window: Window; leftMinutes: number }
  | { kind: "over"; window: Window }
  | { kind: "none" };

/** Where `nowMinutes` (minutes since local midnight) sits among today's windows. */
export function windowStatus(windows: readonly Window[], nowMinutes: number): WindowStatus {
  const sorted = [...windows].sort((a, b) => a[0] - b[0]);
  for (const w of sorted) {
    if (nowMinutes < w[0]) return { kind: "soon", window: w, inMinutes: w[0] - nowMinutes };
    if (nowMinutes < w[1]) return { kind: "open", window: w, leftMinutes: w[1] - nowMinutes };
  }
  const last = sorted.at(-1);
  return last ? { kind: "over", window: last } : { kind: "none" };
}

/** "2h 40min", "35min" */
export function durationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h${m ? ` ${m}min` : ""}` : `${m}min`;
}
