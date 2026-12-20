import { addDays, localDate, parseLocalDate } from "@/lib/time";
import type { Session } from "../session";
import type { DailyCount } from "./activities";
import { PLATFORMS, STAGES, type Platform, type Stage } from "./content";

/**
 * Numbers for the Overview panel. Everything is counted from stored rows; an
 * empty library shows zeros and the first steps, never sample data.
 */

/** Board stages where the work is happening (between "approved" and "ready"). */
export const WORKING_STAGES: readonly Stage[] = ["scripting", "recording", "editing", "review"];

export interface PipelineCounts {
  byStage: Record<Stage, number>;
  byPlatform: Record<Platform, number>;
  /** Contents with no platform marked. */
  noPlatform: number;
}

/** Live (not deleted, not cancelled) contents per board stage and per platform. */
export async function pipelineCounts(s: Session): Promise<PipelineCounts> {
  const stages = await s.driver.select<{ stage: Stage; n: number }>(
    `SELECT stage, COUNT(*) AS n FROM content_items
     WHERE deleted_at IS NULL AND status != 'cancelled' GROUP BY stage`,
  );
  const platforms = await s.driver.select<{ platform: Platform; n: number }>(
    `SELECT cp.platform AS platform, COUNT(DISTINCT cp.content_item_id) AS n
     FROM content_platforms cp JOIN content_items ci ON ci.id = cp.content_item_id
     WHERE cp.deleted_at IS NULL AND ci.deleted_at IS NULL AND ci.status != 'cancelled'
     GROUP BY cp.platform`,
  );
  const [none] = await s.driver.select<{ n: number }>(
    `SELECT COUNT(*) AS n FROM content_items ci
     WHERE ci.deleted_at IS NULL AND ci.status != 'cancelled'
       AND NOT EXISTS (SELECT 1 FROM content_platforms cp WHERE cp.content_item_id = ci.id AND cp.deleted_at IS NULL)`,
  );
  const byStage = Object.fromEntries(STAGES.map((st) => [st, 0])) as Record<Stage, number>;
  for (const r of stages) if (r.stage in byStage) byStage[r.stage] = r.n;
  const byPlatform = Object.fromEntries(PLATFORMS.map((p) => [p, 0])) as Record<Platform, number>;
  for (const r of platforms) if (r.platform in byPlatform) byPlatform[r.platform] = r.n;
  return { byStage, byPlatform, noPlatform: none?.n ?? 0 };
}

export interface WeekBar {
  /** First day of the week (YYYY-MM-DD). */
  start: string;
  ideas: number;
  production: number;
  published: number;
}

/**
 * The last `weeks` weeks (the current one last) of ideas created, contents
 * that entered production and contents published, from the heatmap's counts.
 */
export function weeklyRhythm(counts: DailyCount[], today: Date, weekStartsOn: 0 | 1 = 0, weeks = 12): WeekBar[] {
  const todayDay = parseLocalDate(localDate(today));
  const thisWeek = addDays(todayDay, -((todayDay.getDay() - weekStartsOn + 7) % 7));
  const bars: WeekBar[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    bars.push({ start: localDate(addDays(thisWeek, -7 * i)), ideas: 0, production: 0, published: 0 });
  }
  const first = bars[0]!.start;
  const index = (date: string) => Math.floor((parseLocalDate(date).getTime() - parseLocalDate(first).getTime()) / (7 * 86_400_000) + 1e-6);
  for (const c of counts) {
    if (c.date < first || c.date > localDate(todayDay)) continue;
    const bar = bars[index(c.date)];
    if (!bar) continue;
    if (c.type === "idea_created") bar.ideas += c.n;
    else if (c.type === "content_in_production") bar.production += c.n;
    else if (c.type === "content_published") bar.published += c.n;
  }
  return bars;
}

/** Sum of one series over the last `n` bars. */
export function lastWeeks(bars: WeekBar[], key: Exclude<keyof WeekBar, "start">, n = 1): number {
  return bars.slice(-n).reduce((a, b) => a + b[key], 0);
}

export type FirstStepId = "profile" | "idea" | "content" | "date" | "preflight" | "published";

export interface FirstStep {
  id: FirstStepId;
  done: boolean;
}

/** The path through the app for a new creator, each step read from the database. */
export async function firstSteps(s: Session): Promise<FirstStep[]> {
  const [row] = await s.driver.select<Record<FirstStepId, number>>(
    `SELECT
       EXISTS (SELECT 1 FROM creator_profiles WHERE deleted_at IS NULL) AS profile,
       EXISTS (SELECT 1 FROM ideas WHERE deleted_at IS NULL) AS idea,
       EXISTS (SELECT 1 FROM content_items WHERE deleted_at IS NULL) AS content,
       EXISTS (SELECT 1 FROM content_items WHERE deleted_at IS NULL AND (scheduled_at IS NOT NULL OR due_at IS NOT NULL)) AS date,
       EXISTS (SELECT 1 FROM preflight_runs WHERE deleted_at IS NULL) AS preflight,
       EXISTS (SELECT 1 FROM content_items WHERE deleted_at IS NULL AND status = 'published') AS published`,
  );
  const ids: FirstStepId[] = ["profile", "idea", "content", "date", "preflight", "published"];
  return ids.map((id) => ({ id, done: !!row?.[id] }));
}
