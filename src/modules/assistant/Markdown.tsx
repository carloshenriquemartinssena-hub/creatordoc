import { Fragment, type ReactNode } from "react";

/**
 * The little Markdown an AI answer uses (bold, italics, code, headings,
 * lists), turned into React elements. No HTML from the answer is ever
 * injected into the page.
 */

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  // `code`, **bold**, *italics* or _italics_, in order of appearance.
  const re = /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*)|(\*[^*\s][^*\n]*?\*)|(\b_[^_\n]+?_\b)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const k = `${key}-${n++}`;
    if (m[1]) out.push(<code key={k} className="rounded bg-canvas px-1 py-px font-mono text-[0.92em]">{t.slice(1, -1)}</code>);
    else if (m[2]) out.push(<strong key={k} className="font-semibold text-ink">{inline(t.slice(2, -2), k)}</strong>);
    else out.push(<em key={k}>{inline(t.slice(1, -1), k)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "h"; level: number; text: string }
  | { kind: "ul" | "ol"; items: string[]; start: number }
  | { kind: "code"; text: string };

export function parseBlocks(src: string): Block[] {
  const blocks: Block[] = [];
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (/^\s*```/.test(line)) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i]!)) body.push(lines[i++]!);
      i++;
      blocks.push({ kind: "code", text: body.join("\n") });
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      blocks.push({ kind: "h", level: h[1]!.length, text: h[2]!.trim() });
      i++;
      continue;
    }
    const bullet = /^\s*[-*•]\s+(.*)$/;
    const number = /^\s*(\d{1,3})[.)]\s+(.*)$/;
    if (bullet.test(line) || number.test(line)) {
      const ordered = number.test(line) && !bullet.test(line);
      const re = ordered ? number : bullet;
      const items: string[] = [];
      const start = ordered ? Number(number.exec(line)![1]) : 1;
      while (i < lines.length && re.test(lines[i]!)) {
        const m = re.exec(lines[i]!)!;
        items.push(ordered ? m[2]! : m[1]!);
        i++;
        // A wrapped item continues on indented lines.
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]!) && !bullet.test(lines[i]!) && !number.test(lines[i]!)) {
          items[items.length - 1] += ` ${lines[i]!.trim()}`;
          i++;
        }
      }
      blocks.push({ kind: ordered ? "ol" : "ul", items, start });
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i]!.trim() && !/^\s*```/.test(lines[i]!) && !/^#{1,4}\s/.test(lines[i]!) && !bullet.test(lines[i]!) && !number.test(lines[i]!)) {
      para.push(lines[i++]!);
    }
    blocks.push({ kind: "p", lines: para });
  }
  return blocks;
}

export function Markdown({ text }: { text: string }) {
  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-ink">
      {parseBlocks(text).map((b, n) => {
        const k = String(n);
        switch (b.kind) {
          case "h":
            return (
              <p key={k} className={b.level <= 2 ? "pt-1 text-[15px] font-semibold" : "pt-1 font-semibold"}>
                {inline(b.text, k)}
              </p>
            );
          case "code":
            return (
              <pre key={k} className="overflow-x-auto rounded-ctl border border-line bg-canvas p-3 font-mono text-xs whitespace-pre-wrap">
                {b.text}
              </pre>
            );
          case "ul":
            return (
              <ul key={k} className="list-disc space-y-1 pl-5 marker:text-ink-faint">
                {b.items.map((it, j) => (
                  <li key={j}>{inline(it, `${k}-${j}`)}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={k} start={b.start} className="list-decimal space-y-1 pl-5 marker:text-ink-faint">
                {b.items.map((it, j) => (
                  <li key={j}>{inline(it, `${k}-${j}`)}</li>
                ))}
              </ol>
            );
          case "p":
            return (
              <p key={k}>
                {b.lines.map((l, j) => (
                  <Fragment key={j}>
                    {j > 0 && <br />}
                    {inline(l, `${k}-${j}`)}
                  </Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}
