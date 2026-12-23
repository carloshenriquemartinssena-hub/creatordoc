/**
 * "Meu mês no IMUNIXX" (0.12): the month of a creator in numbers, for a card
 * the person can save and post in their stories. Only what is in the database
 * (activities, work sessions, Preflight runs); nothing is estimated.
 */
import { zonedDate } from "@/lib/zoned";
import type { Session } from "../session";

export interface MonthRecap {
  /** "2026-12" */
  month: string;
  daysInMonth: number;
  /** Day numbers (1..31) with any activity. */
  activeDays: number[];
  published: number;
  ideas: number;
  minutes: number;
  preflightRuns: number;
  /** Longest run of consecutive active days inside the month. */
  bestStreak: number;
  /** 0 = Sunday … 6 = Saturday; null without activity. */
  strongestWeekday: number | null;
  /** The month is still going (the card says "até agora"). */
  ongoing: boolean;
}

export const WEEKDAY_NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y! - 1}-12` : `${y}-${String(m! - 1).padStart(2, "0")}`;
}

export function daysIn(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(y!, m!, 0).getDate();
}

/** Longest run of consecutive numbers in a sorted list of distinct days. */
export function longestRun(days: readonly number[]): number {
  let best = 0;
  let run = 0;
  let prev = -2;
  for (const d of days) {
    run = d === prev + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

export async function monthRecap(s: Session, month: string): Promise<MonthRecap> {
  const from = `${month}-01`;
  const total = daysIn(month);
  const to = `${month}-${String(total).padStart(2, "0")}`;
  const today = zonedDate(s.now(), s.tz());
  const acts = await s.driver.select<{ date: string; type: string; n: number }>(
    `SELECT local_date AS date, type, COUNT(*) AS n FROM activities
     WHERE deleted_at IS NULL AND local_date BETWEEN ? AND ? GROUP BY local_date, type`,
    [from, to],
  );
  const work = await s.driver.select<{ date: string; minutes: number }>(
    `SELECT local_date AS date, SUM(minutes) AS minutes FROM work_sessions
     WHERE deleted_at IS NULL AND local_date BETWEEN ? AND ? GROUP BY local_date`,
    [from, to],
  );
  // Runs carry only an instant: read a few days around the month and keep the ones whose local day falls in it.
  const runs = await s.driver.select<{ created_at: number }>(
    `SELECT r.created_at FROM preflight_runs r JOIN preflight_reviews v ON v.id = r.review_id
     WHERE v.deleted_at IS NULL AND r.created_at BETWEEN ? AND ?`,
    [Date.parse(`${from}T00:00:00Z`) - 2 * 86_400_000, Date.parse(`${to}T23:59:59Z`) + 2 * 86_400_000],
  );
  const active = new Set<number>();
  const perWeekday = [0, 0, 0, 0, 0, 0, 0];
  let published = 0;
  let ideas = 0;
  let minutes = 0;
  const mark = (date: string, weight: number) => {
    const day = Number(date.slice(8, 10));
    active.add(day);
    perWeekday[new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, day).getDay()]! += weight;
  };
  for (const a of acts) {
    mark(a.date, a.n);
    if (a.type === "content_published") published += a.n;
    if (a.type === "idea_created") ideas += a.n;
  }
  for (const w of work) {
    mark(w.date, 1);
    minutes += w.minutes;
  }
  const activeDays = [...active].sort((a, b) => a - b);
  const top = Math.max(...perWeekday);
  return {
    month,
    daysInMonth: total,
    activeDays,
    published,
    ideas,
    minutes,
    preflightRuns: runs.filter((r) => monthOf(zonedDate(r.created_at, s.tz())) === month).length,
    bestStreak: longestRun(activeDays),
    strongestWeekday: top > 0 ? perWeekday.indexOf(top) : null,
    ongoing: today >= from && today <= to,
  };
}

/** The month the card starts on: the past one in the first 3 days of a month, else the current. */
export function defaultRecapMonth(today: string): string {
  return Number(today.slice(8, 10)) <= 3 ? previousMonth(monthOf(today)) : monthOf(today);
}

/** One short, true sentence for the card, from the numbers alone. */
export function recapHeadline(r: MonthRecap): string {
  const n = r.activeDays.length;
  if (n === 0) return "Um mês para recomeçar com tudo.";
  if (r.bestStreak >= 14) return `${r.bestStreak} dias seguidos criando. Imparável.`;
  if (r.published >= 12) return `${r.published} publicações. Que ritmo!`;
  if (n >= 20) return `Presente em ${n} dias do mês.`;
  if (r.published > 0) return `${r.published} ${r.published === 1 ? "publicação" : "publicações"} no ar e muito mais vindo.`;
  return `${n} ${n === 1 ? "dia" : "dias"} construindo o próximo passo.`;
}
