import { addDays, localDate, parseLocalDate } from "./time";

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

function valid(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1970 || y > 2200) return null;
  const date = new Date(y, m - 1, d);
  if (date.getMonth() !== m - 1) return null;
  return localDate(date);
}

/**
 * What people type in a date field, in Brazilian order: "hoje", "amanhã",
 * "ontem", "+3", "20/12", "20/12/26", "20/12/2026", "2026-12-20".
 * Returns YYYY-MM-DD or null.
 */
export function parseDateInput(text: string, today: string): string | null {
  const t = fold(text);
  if (!t) return null;
  const base = parseLocalDate(today);
  if (t === "hoje") return today;
  if (t === "amanha") return localDate(addDays(base, 1));
  if (t === "ontem") return localDate(addDays(base, -1));
  let m = /^([+-])\s*(\d{1,3})$/.exec(t);
  if (m) return localDate(addDays(base, (m[1] === "-" ? -1 : 1) * Number(m[2])));
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return valid(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(t);
  if (m) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : base.getFullYear();
    return valid(y, Number(m[2]), Number(m[1]));
  }
  return null;
}

/** "9", "930", "09:30", "9h", "9h30", "18:05" → minutes since midnight. */
export function parseTimeInput(text: string): number | null {
  const t = fold(text).replace(/\s+/g, "");
  if (!t) return null;
  let m = /^(\d{1,2})(?:[:h.](\d{2})?)?$/.exec(t);
  let h: number;
  let min: number;
  if (m) {
    h = Number(m[1]);
    min = m[2] ? Number(m[2]) : 0;
  } else {
    m = /^(\d{1,2})(\d{2})$/.exec(t);
    if (!m) return null;
    h = Number(m[1]);
    min = Number(m[2]);
  }
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/**
 * Duration typed by a person → seconds. Accepts "90", "90s", "1:30", "01:02:03",
 * "2 min", "2min30", "1h", "1h20". A bare number means seconds.
 */
export function parseDurationInput(text: string): number | null {
  const t = fold(text).replace(/\s+/g, "").replace(/,/g, ".");
  if (!t) return null;
  let m = /^(\d+)(?::(\d{1,2}))(?::(\d{1,2}))?$/.exec(t);
  if (m) {
    const parts = [m[1], m[2], m[3]].filter((x): x is string => x != null).map(Number);
    if (parts.slice(1).some((p) => p > 59)) return null;
    const secs = parts.length === 3 ? parts[0]! * 3600 + parts[1]! * 60 + parts[2]! : parts[0]! * 60 + parts[1]!;
    return secs > 0 ? secs : null;
  }
  m = /^(?:(\d+)h)?(?:(\d+)(?:min|m))?(?:(\d+)s?)?$/.exec(t);
  if (m && (m[1] || m[2] || m[3])) {
    // "2min30" → the trailing number is seconds; "1h20" → minutes.
    const h = Number(m[1] ?? 0);
    let min = Number(m[2] ?? 0);
    let s = Number(m[3] ?? 0);
    if (m[1] && !m[2] && m[3] && !t.endsWith("s")) {
      min = s;
      s = 0;
    }
    const secs = h * 3600 + min * 60 + s;
    return secs > 0 ? secs : null;
  }
  return null;
}

/** 90 → "1:30"; 3725 → "1:02:05". */
export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}
