/**
 * Word-level comparison of the original script and the new one, for the
 * side-by-side view of the Vacina (product doc §4.2). Longest common
 * subsequence over words; long texts fall back to lines to stay fast.
 */

export interface DiffPart {
  kind: "same" | "added" | "removed";
  text: string;
}

const MAX_WORDS = 2500;

/** Words (or lines) and line breaks; spaces are not compared, only re-added. */
function tokens(text: string, byLine: boolean): string[] {
  if (byLine) return text.split(/\n/).flatMap((l, i) => (i ? ["\n", l] : [l])).filter((t) => t !== "");
  return text.split(/(\n)|[ \t]+/).filter((t): t is string => !!t);
}

const shown = (t: string) => (t === "\n" ? "\n" : `${t} `);

export function diffWords(before: string, after: string): DiffPart[] {
  const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
  const byLine = words(before) > MAX_WORDS || words(after) > MAX_WORDS;
  const a = tokens(before, byLine);
  const b = tokens(after, byLine);
  const n = a.length;
  const m = b.length;
  // LCS table over tokens (whitespace tokens included so spacing is kept).
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  const out: DiffPart[] = [];
  const push = (kind: DiffPart["kind"], text: string) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind) last.text += text;
    else out.push({ kind, text });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      push("same", shown(a[i]!));
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) push("removed", shown(a[i++]!));
    else push("added", shown(b[j++]!));
  }
  while (i < n) push("removed", shown(a[i++]!));
  while (j < m) push("added", shown(b[j++]!));
  const last = out[out.length - 1];
  if (last) last.text = last.text.trimEnd();
  return out;
}
