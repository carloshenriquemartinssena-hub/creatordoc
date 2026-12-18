import { fold } from "../db/fold";

/** Hashtags as written ("#Receita"), in order. */
export function hashtags(text: string): string[] {
  return [...text.matchAll(/(?:^|[^\p{L}\p{N}_&])#([\p{L}\p{N}_]+)/gu)].map((m) => `#${m[1]}`);
}

/** Size in bytes as UTF-8 (YouTube counts the description in bytes). */
export function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Characters as people count them (an emoji is one, not two code units). */
export function charCount(text: string): number {
  return [...text].length;
}

export function words(text: string): string[] {
  return fold(text).match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** Common Portuguese and English words that say nothing about the subject. */
const STOP = new Set(
  (
    "a o as os um uma uns umas de da do das dos dum duma em no na nos nas num numa por pelo pela pelos pelas " +
    "para pra pro com sem sob sobre e ou mas que se ja nao sim eu tu ele ela nos vos eles elas me te lhe meu " +
    "minha seu sua isso isto esse essa este esta aquele aquela como quando onde qual quais quem mais menos muito " +
    "muita muitos muitas pouco tudo todo toda todos todas voce voces ao aos a la lo vai vou ser ter fazer foi era " +
    "sao tem the of and to in on for with how what why is are my your this that you i it be"
  ).split(" "),
);

/** Words that carry meaning, for comparing a title with its script. */
export function keywords(text: string): string[] {
  return words(text).filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w));
}

/** Sentences, roughly: split on . ! ? and line breaks. */
export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+|\n+/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Speech rate used to estimate how long a script takes to say (pt-BR, natural pace). */
export const WORDS_PER_MINUTE = 150;

export function speechSeconds(wordCount: number): number {
  return Math.round((wordCount / WORDS_PER_MINUTE) * 60);
}

/** Where a folded term appears in a text, as a short quote for evidence. */
export function quoteAround(text: string, term: string, radius = 30): string | null {
  const folded = fold(text);
  const i = folded.indexOf(fold(term));
  if (i < 0) return null;
  const start = Math.max(0, i - radius);
  const end = Math.min(text.length, i + term.length + radius);
  return `${start > 0 ? "…" : ""}${text.slice(start, end).replace(/\s+/g, " ").trim()}${end < text.length ? "…" : ""}`;
}

export function containsTerm(text: string, term: string): boolean {
  const t = fold(term).trim();
  if (!t) return false;
  // Whole words only, so "sal" does not match "salada".
  const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "u").test(fold(text));
}

export function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;
}
