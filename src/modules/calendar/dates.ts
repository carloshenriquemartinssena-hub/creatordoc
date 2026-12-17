import { addDays, localDate, parseLocalDate } from "@/lib/time";

export type CalendarView = "month" | "week" | "day" | "list";

const monthFmt = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
const dayMonthFmt = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" });
const fullFmt = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const weekdayFmt = new Intl.DateTimeFormat("pt-BR", { weekday: "short" });

export function shiftDate(date: string, days: number): string {
  return localDate(addDays(parseLocalDate(date), days));
}

export function startOfWeek(date: string, weekStartsOn: 0 | 1): string {
  const d = parseLocalDate(date);
  const diff = (d.getDay() - weekStartsOn + 7) % 7;
  return shiftDate(date, -diff);
}

export function shiftMonth(date: string, months: number): string {
  const d = parseLocalDate(date);
  // Day 1 avoids 31 Jan + 1 month = 3 Mar.
  return localDate(new Date(d.getFullYear(), d.getMonth() + months, 1));
}

/** Days shown by a view (inclusive), always whole weeks for the month grid. */
export function visibleRange(view: CalendarView, anchor: string, weekStartsOn: 0 | 1): { from: string; to: string; days: string[] } {
  let from: string;
  let count: number;
  if (view === "day") {
    from = anchor;
    count = 1;
  } else if (view === "week") {
    from = startOfWeek(anchor, weekStartsOn);
    count = 7;
  } else {
    const a = parseLocalDate(anchor);
    const first = localDate(new Date(a.getFullYear(), a.getMonth(), 1));
    const last = localDate(new Date(a.getFullYear(), a.getMonth() + 1, 0));
    from = startOfWeek(first, weekStartsOn);
    const end = shiftDate(startOfWeek(last, weekStartsOn), 6);
    count = Math.round((parseLocalDate(end).getTime() - parseLocalDate(from).getTime()) / 86_400_000) + 1;
  }
  const days = Array.from({ length: count }, (_, i) => shiftDate(from, i));
  return { from, to: days.at(-1)!, days };
}

export function step(view: CalendarView, anchor: string, dir: -1 | 1): string {
  if (view === "month") return shiftMonth(anchor, dir);
  if (view === "week") return shiftDate(anchor, 7 * dir);
  if (view === "day") return shiftDate(anchor, dir);
  return shiftMonth(anchor, dir);
}

export function periodLabel(view: CalendarView, anchor: string, weekStartsOn: 0 | 1): string {
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (view === "month" || view === "list") return cap(monthFmt.format(parseLocalDate(anchor)));
  if (view === "day") return cap(fullFmt.format(parseLocalDate(anchor)));
  const { from, to } = visibleRange("week", anchor, weekStartsOn);
  const a = parseLocalDate(from);
  const b = parseLocalDate(to);
  const year = b.getFullYear();
  return `${dayMonthFmt.format(a)} – ${dayMonthFmt.format(b)} de ${year}`;
}

export function weekdayLabels(weekStartsOn: 0 | 1): string[] {
  // 2023-01-01 was a Sunday.
  return Array.from({ length: 7 }, (_, i) => {
    const s = weekdayFmt.format(new Date(2023, 0, 1 + ((i + weekStartsOn) % 7)));
    return s.replace(".", "");
  });
}
