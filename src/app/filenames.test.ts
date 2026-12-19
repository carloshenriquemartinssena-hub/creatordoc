import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Windows ignores letter case in file names. Two modules that differ only in
// case (tour.ts and Tour.tsx) resolve to the same file there and break the
// installer build, even though Linux and the tests are fine.
function modules(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) modules(path, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(path.replace(/\.(ts|tsx)$/, ""));
  }
  return out;
}

describe("nomes de arquivo", () => {
  it("nenhum módulo difere de outro só em maiúsculas e minúsculas", () => {
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const m of modules("src")) {
      const key = m.toLowerCase();
      const other = seen.get(key);
      if (other && other !== m) clashes.push(`${other} × ${m}`);
      seen.set(key, m);
    }
    expect(clashes).toEqual([]);
  });
});
