/** Calendar day in the user's local time zone, as YYYY-MM-DD. */
export function localDate(ts: number | Date = Date.now()): string {
  const d = ts instanceof Date ? ts : new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Parses YYYY-MM-DD as a local-time date at midnight. */
export function parseLocalDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function timeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

const rtf = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });
const dateFmt = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", year: "numeric" });
const dateShortFmt = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" });
const dateTimeFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" });
const timeFmt = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const weekdayFmt = new Intl.DateTimeFormat("pt-BR", { weekday: "long" });
const longDayFmt = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });

export const fmt = {
  date: (ts: number | Date) => dateFmt.format(ts),
  dateShort: (ts: number | Date) => dateShortFmt.format(ts),
  dateTime: (ts: number | Date) => dateTimeFmt.format(ts),
  time: (ts: number | Date) => timeFmt.format(ts),
  longDay: (ts: number | Date) => longDayFmt.format(ts),
  weekday: (ts: number | Date) => weekdayFmt.format(ts),
  relative(ts: number, now = Date.now()): string {
    const diff = ts - now;
    const abs = Math.abs(diff);
    if (abs < 45_000) return "agora";
    if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), "minute");
    if (abs < 86_400_000) return rtf.format(Math.round(diff / 3_600_000), "hour");
    if (abs < 7 * 86_400_000) return rtf.format(Math.round(diff / 86_400_000), "day");
    return dateFmt.format(ts);
  },
  bytes(n: number): string {
    const f = (v: number, d: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: d, minimumFractionDigits: d });
    if (n < 1024) return `${n} B`;
    if (n < 1024 ** 2) return `${f(n / 1024, 0)} KB`;
    if (n < 1024 ** 3) return `${f(n / 1024 ** 2, 1)} MB`;
    return `${f(n / 1024 ** 3, 2)} GB`;
  },
  count(n: number, one: string, many: string) {
    return `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;
  },
};
