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
