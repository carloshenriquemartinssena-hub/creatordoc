import { describe, expect, it } from "vitest";
import { ANGLE_COUNT, buildSuggestions, ideaOfTheDay, subjectsOf, suggestionNotes } from "./suggestions";

const profile = {
  mainNiche: "Culinária",
  secondaryNiches: ["pão caseiro"],
  audience: "Mães que trabalham fora",
  formats: [] as never[],
  avoidTopics: [] as string[],
};

describe("Ideias sem fim", () => {
  it("builds suggestions on the niche and the audience, in good Portuguese", () => {
    const list = buildSuggestions({ profile, day: "2026-12-20", count: 200 });
    expect(list).toHaveLength(ANGLE_COUNT * 2);
    const erros = list.find((s) => s.key === "erros:culinaria")!;
    expect(erros.title).toBe("3 erros comuns de mães que trabalham fora em culinária");
    const comeco = list.find((s) => s.key === "comeco:pao caseiro")!;
    expect(comeco.title).toBe("Pão caseiro para quem está começando: o primeiro passo");
    expect(list.every((s) => !/\{[nNp]\}/.test(s.title + s.hook + s.steps.join("")))).toBe(true);
  });

  it("keeps names and acronyms as written", () => {
    const [s] = buildSuggestions({ profile: { ...profile, mainNiche: "SEO para YouTube", secondaryNiches: [] }, day: "2026-12-20", count: 200 }).filter(
      (x) => x.key.startsWith("hoje:"),
    );
    expect(s!.title).toBe("O que eu faria se começasse em SEO para YouTube hoje");
  });

  it("is the same all day, changes the next day, and pages never repeat until all were shown", () => {
    const a = buildSuggestions({ profile, day: "2026-12-20" }).map((s) => s.key);
    expect(buildSuggestions({ profile, day: "2026-12-20" }).map((s) => s.key)).toEqual(a);
    expect(buildSuggestions({ profile, day: "2026-12-21" }).map((s) => s.key)).not.toEqual(a);
    const seen = new Set<string>();
    const pages = Math.floor((ANGLE_COUNT * 2) / 6);
    for (let p = 0; p < pages; p++) for (const s of buildSuggestions({ profile, day: "2026-12-20", page: p })) seen.add(s.key);
    expect(seen.size).toBe(pages * 6);
    // And it goes on: there is always a next page.
    expect(buildSuggestions({ profile, day: "2026-12-20", page: 500 })).toHaveLength(6);
  });

  it("a typed topic replaces the niches", () => {
    const list = buildSuggestions({ profile, topic: "  air fryer ", day: "2026-12-20", count: 3 });
    expect(list.every((s) => s.subject === "air fryer")).toBe(true);
    expect(subjectsOf({ profile: { ...profile, mainNiche: "", secondaryNiches: [] } })).toEqual([]);
    expect(buildSuggestions({ profile: { ...profile, mainNiche: "", secondaryNiches: [] }, day: "2026-12-20" })).toEqual([]);
  });

  it("leaves out set-aside ideas and avoided topics, and puts the creator's formats first", () => {
    const dismissed = new Set(["erros:culinaria"]);
    const list = buildSuggestions({ profile, day: "2026-12-20", count: 200, dismissed });
    expect(list.some((s) => s.key === "erros:culinaria")).toBe(false);
    const noPrice = buildSuggestions({ profile: { ...profile, avoidTopics: ["custa"] }, day: "2026-12-20", count: 200 });
    expect(noPrice.some((s) => s.key.startsWith("custo:"))).toBe(false);
    const carousels = buildSuggestions({ profile: { ...profile, formats: ["carousel"] as never[] }, day: "2026-12-20", count: 2 });
    expect(carousels.every((s) => s.kind === "carousel")).toBe(true);
  });

  it("gives one idea of the day and notes to save with it", () => {
    const s = ideaOfTheDay({ profile, day: "2026-12-20" })!;
    expect(s).toEqual(buildSuggestions({ profile, day: "2026-12-20" })[0]);
    expect(suggestionNotes(s)).toContain("Abertura:");
  });

  it("setting an idea aside never changes the others, nor the idea of the day", () => {
    const day = "2026-12-20";
    const before = buildSuggestions({ profile, day, count: 6 });
    const today = ideaOfTheDay({ profile, day })!;
    const dismissed = new Set([before[2]!.key, before[4]!.key]);
    expect(ideaOfTheDay({ profile, day, dismissed })).toEqual(today);
    const after = buildSuggestions({ profile, day, count: 4, dismissed });
    expect(after.map((s) => s.key)).toEqual(before.filter((s) => !dismissed.has(s.key)).map((s) => s.key));
    // Setting aside the idea of the day moves to the next one.
    expect(ideaOfTheDay({ profile, day, dismissed: new Set([today.key]) })).toEqual(before[1]);
  });
});
