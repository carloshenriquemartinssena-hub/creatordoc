import { describe, expect, it } from "vitest";
import { parseBlocks } from "./Markdown";

describe("Assistant Markdown", () => {
  it("reads paragraphs, headings, lists and code", () => {
    const b = parseBlocks("## Roteiro\nLinha 1\nLinha 2\n\n- a\n- b\n\n3. três\n4. quatro\n\n```\n<b>não é html</b>\n```");
    expect(b).toEqual([
      { kind: "h", level: 2, text: "Roteiro" },
      { kind: "p", lines: ["Linha 1", "Linha 2"] },
      { kind: "ul", items: ["a", "b"], start: 1 },
      { kind: "ol", items: ["três", "quatro"], start: 3 },
      { kind: "code", text: "<b>não é html</b>" },
    ]);
  });
});
