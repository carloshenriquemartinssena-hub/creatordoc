/**
 * Time-zone arithmetic without a dependency. Instants are stored as UTC epoch
 * ms; the calendar works in wall-clock days and minutes of a given IANA zone.
 */

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(tz, f);
  }
  return f;
}

export interface WallParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function zonedParts(ts: number, tz: string): WallParts {
  const out: Record<string, number> = {};
  for (const p of formatter(tz).formatToParts(ts)) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return {
    year: out.year!,
    month: out.month!,
    day: out.day!,
    hour: out.hour === 24 ? 0 : out.hour!,
    minute: out.minute!,
    second: out.second!,
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Calendar day of `ts` in `tz`, as YYYY-MM-DD. */
export function zonedDate(ts: number, tz: string): string {
  const p = zonedParts(ts, tz);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Minutes since midnight of `ts` in `tz`. */
export function zonedMinutes(ts: number, tz: string): number {
  const p = zonedParts(ts, tz);
  return p.hour * 60 + p.minute;
}

function offsetAt(ts: number, tz: string): number {
  const p = zonedParts(ts, tz);
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return wall - Math.floor(ts / 1000) * 1000;
}

/**
 * UTC instant of the wall time `date` + `minutes` in `tz`. A wall time that
 * does not exist (skipped by a DST jump) resolves to the instant just after
 * the jump; an ambiguous one resolves to its first occurrence.
 */
export function wallTimeToUtc(date: string, minutes: number, tz: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y!, m! - 1, d!, 0, minutes);
  const first = guess - offsetAt(guess, tz);
  const second = guess - offsetAt(first, tz);
  if (first === second) return first;
  // Around a transition the two estimates differ; keep the one that maps back
  // to the requested wall time, otherwise the later (post-jump) instant.
  const back = (t: number) => zonedDate(t, tz) === date && zonedMinutes(t, tz) === minutes;
  if (back(Math.min(first, second))) return Math.min(first, second);
  if (back(Math.max(first, second))) return Math.max(first, second);
  return Math.max(first, second);
}

export function minutesLabel(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** Parses "HH:MM" into minutes since midnight; null when empty or invalid. */
export function parseMinutes(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}
