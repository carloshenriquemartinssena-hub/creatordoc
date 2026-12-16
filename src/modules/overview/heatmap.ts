import { addDays, localDate, parseLocalDate } from "@/lib/time";
import type { ActivityType, DailyCount } from "@/services/repos/activities";

export interface HeatDay {
  date: string;
  total: number;
  byType: Partial<Record<ActivityType, number>>;
  level: 0 | 1 | 2 | 3 | 4;
  /** False for padding cells outside the 365-day window. */
  inRange: boolean;
}

export interface Heatmap {
  /** Columns are weeks, rows are weekdays (starting at `weekStartsOn`). */
  weeks: HeatDay[][];
  monthLabels: { col: number; label: string }[];
  total: number;
  activeDays: number;
  thresholds: [number, number, number];
}

const monthFmt = new Intl.DateTimeFormat("pt-BR", { month: "short" });

/**
 * Level cut-offs from the distribution of the user's own active days (like
 * GitHub), so a light week and a heavy week stay distinguishable at any volume.
 */
export function thresholds(totals: number[]): [number, number, number] {
  const active = totals.filter((n) => n > 0).sort((a, b) => a - b);
  if (active.length === 0) return [1, 2, 3];
  const q = (p: number) => active[Math.min(active.length - 1, Math.floor(p * active.length))]!;
  const t1 = Math.max(1, q(0.25));
  const t2 = Math.max(t1 + 1, q(0.5));
  const t3 = Math.max(t2 + 1, q(0.75));
  return [t1, t2, t3];
}

export function levelFor(total: number, [t1, t2, t3]: [number, number, number]): HeatDay["level"] {
  if (total <= 0) return 0;
  if (total < t1) return 1;
  if (total < t2) return 2;
  if (total < t3) return 3;
  return 4;
}

export function buildHeatmap(counts: DailyCount[], today: Date, weekStartsOn: 0 | 1 = 0, days = 365): Heatmap {
  const byDate = new Map<string, HeatDay["byType"]>();
  for (const c of counts) {
    const entry = byDate.get(c.date) ?? {};
    entry[c.type] = (entry[c.type] ?? 0) + c.n;
    byDate.set(c.date, entry);
  }
  const todayKey = localDate(today);
  const first = addDays(parseLocalDate(todayKey), -(days - 1));
  const firstKey = localDate(first);
  const offset = (first.getDay() - weekStartsOn + 7) % 7;
  const gridStart = addDays(first, -offset);

  const cells: Omit<HeatDay, "level">[] = [];
  for (let d = gridStart; localDate(d) <= todayKey; d = addDays(d, 1)) {
    const key = localDate(d);
    const byType = byDate.get(key) ?? {};
    const total = Object.values(byType).reduce((a, b) => a + (b ?? 0), 0);
    cells.push({ date: key, total, byType, inRange: key >= firstKey });
  }
  const t = thresholds(cells.filter((c) => c.inRange).map((c) => c.total));
  const weeks: HeatDay[][] = [];
  cells.forEach((c, i) => {
    (weeks[Math.floor(i / 7)] ??= []).push({ ...c, level: c.inRange ? levelFor(c.total, t) : 0 });
  });
  // A column is labelled when its first day starts a new month; a label that
  // would sit closer than 3 columns to the next one is dropped (GitHub does the same).
  const raw: Heatmap["monthLabels"] = [];
  let lastMonth = -1;
  weeks.forEach((week, col) => {
    const m = parseLocalDate(week[0]!.date).getMonth();
    if (m !== lastMonth) {
      raw.push({ col, label: monthFmt.format(parseLocalDate(week[0]!.date)).replace(".", "") });
      lastMonth = m;
    }
  });
  const monthLabels = raw.filter((l, i) => !raw[i + 1] || raw[i + 1]!.col - l.col >= 3);
  const inRange = cells.filter((c) => c.inRange);
  return {
    weeks,
    monthLabels,
    total: inRange.reduce((a, c) => a + c.total, 0),
    activeDays: inRange.filter((c) => c.total > 0).length,
    thresholds: t,
  };
}

/** Current streak survives until the end of today; best streak is all-time. */
export function streaks(activeDates: string[], today: Date): { current: number; best: number } {
  const set = new Set(activeDates);
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of [...set].sort()) {
    run = prev && localDate(addDays(parseLocalDate(prev), 1)) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  const todayKey = localDate(today);
  let cursor = set.has(todayKey) ? parseLocalDate(todayKey) : addDays(parseLocalDate(todayKey), -1);
  let current = 0;
  while (set.has(localDate(cursor))) {
    current++;
    cursor = addDays(cursor, -1);
  }
  return { current, best };
}

export interface PeriodSummary {
  thisWeek: number;
  lastWeek: number;
  thisMonth: number;
  lastMonth: number;
  /** Average per week over the last 12 complete-or-current weeks. */
  ideasPerWeek: number;
  publishedPerWeek: number;
}

export function periodSummary(counts: DailyCount[], today: Date, weekStartsOn: 0 | 1 = 0): PeriodSummary {
  const t = parseLocalDate(localDate(today));
  const weekStart = addDays(t, -((t.getDay() - weekStartsOn + 7) % 7));
  const lastWeekStart = addDays(weekStart, -7);
  const monthStart = new Date(t.getFullYear(), t.getMonth(), 1);
  const lastMonthStart = new Date(t.getFullYear(), t.getMonth() - 1, 1);
  const twelveWeeksStart = addDays(weekStart, -77);
  const k = (d: Date) => localDate(d);
  const sum = (from: Date, to: Date, pred: (c: DailyCount) => boolean = () => true) =>
    counts.filter((c) => c.date >= k(from) && c.date < k(to) && pred(c)).reduce((a, c) => a + c.n, 0);
  const tomorrow = addDays(t, 1);
  return {
    thisWeek: sum(weekStart, tomorrow),
    lastWeek: sum(lastWeekStart, weekStart),
    thisMonth: sum(monthStart, tomorrow),
    lastMonth: sum(lastMonthStart, monthStart),
    ideasPerWeek: sum(twelveWeeksStart, tomorrow, (c) => c.type === "idea_created") / 12,
    publishedPerWeek: sum(twelveWeeksStart, tomorrow, (c) => c.type === "content_published") / 12,
  };
}
