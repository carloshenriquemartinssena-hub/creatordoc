/**
 * Reading the reports that YouTube Studio, TikTok Studio and Meta export.
 * Tolerant on purpose: BOM, comma, semicolon or tab, quoted fields with line
 * breaks, Portuguese or English numbers and dates. Nothing here guesses a
 * value it cannot read: an unreadable cell becomes null.
 */

/** Rows of cells. The delimiter is whichever of , ; or tab the header uses most. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const firstLine = src.slice(0, src.search(/\r?\n|$/));
  const counts = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length - 1] as const);
  const delim = counts.reduce((a, b) => (b[1] > a[1] ? b : a))[0];

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === "") quoted = true;
    else if (ch === delim) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row.map((c) => c.trim()));
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row.map((c) => c.trim()));
  return rows;
}

/**
 * A number as either language writes it: "1.234", "1,234", "1.234,5",
 * "12,5", "3 456", "12%". When only one separator appears and exactly three
 * digits follow it, it groups thousands (counts are whole numbers).
 */
export function parseNumber(raw: string): number | null {
  let s = raw.replace(/[\s\u00a0%]/g, "").replace(/^\+/, "");
  if (!s || s === "-" || s === "—") return null;
  const hasDot = s.includes(".");
  const hasComma = s.includes(",");
  if (hasDot && hasComma) {
    const decimal = s.lastIndexOf(",") > s.lastIndexOf(".") ? "," : ".";
    s = s.split(decimal === "," ? "." : ",").join("").replace(",", ".");
  } else if (hasDot || hasComma) {
    const sep = hasDot ? "." : ",";
    const parts = s.split(sep);
    const thousands = parts.length > 2 || (parts.length === 2 && parts[1]!.length === 3 && parts[0] !== "0" && parts[0] !== "-0");
    s = thousands ? parts.join("") : parts.join(".");
  }
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const MONTHS: Record<string, number> = {
  jan: 1, janeiro: 1, january: 1,
  fev: 2, fevereiro: 2, feb: 2, february: 2,
  mar: 3, marco: 3, march: 3,
  abr: 4, abril: 4, apr: 4, april: 4,
  mai: 5, maio: 5, may: 5,
  jun: 6, junho: 6, june: 6,
  jul: 7, julho: 7, july: 7,
  ago: 8, agosto: 8, aug: 8, august: 8,
  set: 9, setembro: 9, sep: 9, sept: 9, september: 9,
  out: 10, outubro: 10, oct: 10, october: 10,
  nov: 11, novembro: 11, november: 11,
  dez: 12, dezembro: 12, dec: 12, december: 12,
};

function ymd(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * A day (YYYY-MM-DD) from "2026-12-01", "2026-12-01T10:00:00Z", "01/12/2026"
 * (day first, as in Brazil, unless `order` or the numbers say month first), "Dec 1, 2026", "1 de dez. de 2026", "December 1" (the latest such
 * day not after `today`).
 */
export function parseDay(raw: string, today: string, order: "dmy" | "mdy" = "dmy"): string | null {
  const s = raw.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return ymd(+m[1]!, +m[2]!, +m[3]!);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    const y = m[3]!.length === 2 ? 2000 + +m[3]! : +m[3]!;
    const a = +m[1]!;
    const b = +m[2]!;
    const monthFirst = order === "mdy" ? a <= 12 : b > 12 && a <= 12;
    return monthFirst ? ymd(y, a, b) : ymd(y, b, a);
  }
  const words = s.replace(/[.,]/g, " ").replace(/\bde\b/g, " ").split(/\s+/).filter(Boolean);
  let day: number | null = null;
  let month: number | null = null;
  let year: number | null = null;
  for (const w of words) {
    if (/^\d{4}$/.test(w)) year = +w;
    else if (/^\d{1,2}$/.test(w)) day = +w;
    else if (MONTHS[w] !== undefined) month = MONTHS[w]!;
    else if (/^\d{1,2}:\d{2}/.test(w) || w === "am" || w === "pm") continue;
    else return null;
  }
  if (day == null || month == null) return null;
  if (year != null) return ymd(year, month, day);
  const ty = +today.slice(0, 4);
  const guess = ymd(ty, month, day);
  return guess && guess > today ? ymd(ty - 1, month, day) : guess;
}

/**
 * Whether a column of slash dates is day-first or month-first, from any value
 * that can only be read one way ("25/12" or "12/25"). Day first when unclear.
 */
export function dateOrder(values: string[]): "dmy" | "mdy" {
  for (const v of values) {
    const m = v.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/);
    if (!m) continue;
    if (+m[1]! > 12) return "dmy";
    if (+m[2]! > 12) return "mdy";
  }
  return "dmy";
}
