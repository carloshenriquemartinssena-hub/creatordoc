/**
 * Calendar periods (weeks and months) as YYYY-MM-DD day strings. Pure date
 * arithmetic on days, independent of the device's time zone: the caller
 * decides which day "today" is.
 */
export type PeriodKind = "week" | "month";

export interface Period {
  kind: PeriodKind;
  /** First day, inclusive. */
  start: string;
  /** Day after the last one (exclusive). */
  end: string;
}

const toUtc = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!);
};
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function addDaysTo(day: string, n: number): string {
  return fromUtc(toUtc(day) + n * 86_400_000);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(day: string): number {
  return new Date(toUtc(day)).getUTCDay();
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}

export function periodContaining(day: string, kind: PeriodKind, weekStartsOn: 0 | 1 = 0): Period {
  if (kind === "week") {
    const back = (weekday(day) - weekStartsOn + 7) % 7;
    const start = addDaysTo(day, -back);
    return { kind, start, end: addDaysTo(start, 7) };
  }
  const start = `${day.slice(0, 7)}-01`;
  const [y, m] = start.split("-").map(Number);
  const next = m === 12 ? `${y! + 1}-01-01` : `${y}-${String(m! + 1).padStart(2, "0")}-01`;
  return { kind, start, end: next };
}

export function previousPeriod(p: Period, weekStartsOn: 0 | 1 = 0): Period {
  return periodContaining(addDaysTo(p.start, -1), p.kind, weekStartsOn);
}

export function periodLength(p: Period): number {
  return daysBetween(p.start, p.end);
}

const monthFmt = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const dayFmt = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", timeZone: "UTC" });

/** "15–21 de dez." style labels for weeks, "dezembro de 2026" for months. */
export function periodLabel(p: Period): string {
  if (p.kind === "month") return monthFmt.format(toUtc(p.start));
  const last = addDaysTo(p.end, -1);
  return `${dayFmt.format(toUtc(p.start))} – ${dayFmt.format(toUtc(last))}`;
}
