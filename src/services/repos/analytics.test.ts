import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { parseCsv } from "../analytics/csv";
import { analyticsSummary, guessMapping, importReport, listImports, previewRows, removeImport, restoreImport } from "./analytics";
import { createContent } from "./content";

const TODAY = "2026-12-19";

// Shaped like the files each platform exports (column names and number styles).
const YOUTUBE = `Conteúdo,Título do vídeo,Horário de publicação do vídeo,Duração,Visualizações,Tempo de exibição (horas),Inscritos,Impressões
Total,,,,"12.500",410.5,37,90000
abc123,Pão de fermentação natural,"1 de dez. de 2026",600,"10.000",350.25,30,70000
def456,Erros do pão caseiro,"8 de dez. de 2026",420,"2.500",60.25,7,20000`;

const TIKTOK_DAILY = `Date,Video Views,Profile Views,Likes,Comments,Shares
December 14,1200,30,150,12,9
December 15,800,22,90,4,3`;

const META = `Post ID,Account username,Description,Publish time,Permalink,Post type,Date,Views,Reach,Likes,Shares,Follows,Comments,Saves
179,padaria,Corte do pão #pao,12/10/2026 18:00,https://www.instagram.com/reel/x/,Reel,Lifetime,4000,3000,300,40,12,25,60`;

describe("Creator Analytics", () => {
  it("finds the columns of each platform's report", () => {
    const yt = parseCsv(YOUTUBE);
    expect(guessMapping(yt[0]!)).toMatchObject({ externalId: 0, title: 1, day: 2, views: 4, watchMinutes: 5, followers: 6 });
    expect(guessMapping(parseCsv(TIKTOK_DAILY)[0]!)).toEqual({ day: 0, views: 1, likes: 3, comments: 4, shares: 5 });
    expect(guessMapping(parseCsv(META)[0]!)).toMatchObject({ externalId: 0, title: 2, day: 3, views: 7, likes: 9, shares: 10, followers: 11, comments: 12, saves: 13 });
  });

  it("skips the total row, turns hours into minutes and tells posts from days", () => {
    const yt = parseCsv(YOUTUBE);
    const p = previewRows(yt, guessMapping(yt[0]!), TODAY);
    expect(p).toMatchObject({ kind: "posts", from: "2026-12-01", to: "2026-12-08", skipped: 1 });
    expect(p.rows[0]).toEqual({
      day: "2026-12-01",
      title: "Pão de fermentação natural",
      externalId: "abc123",
      views: 10000,
      likes: null,
      comments: null,
      shares: null,
      saves: null,
      followers: 30,
      watchMinutes: 21015,
    });
    const tt = parseCsv(TIKTOK_DAILY);
    expect(previewRows(tt, guessMapping(tt[0]!), TODAY)).toMatchObject({ kind: "daily", from: "2026-12-14", to: "2026-12-15" });
  });

  it("imports, links posts to contents by title and sums without counting twice", async () => {
    const { session } = await testSession();
    const content = await createContent(session, { title: "Pão de fermentação natural" });
    const load = async (platform: "youtube" | "tiktok" | "instagram", csv: string, fileName: string) => {
      const t = parseCsv(csv);
      const map = guessMapping(t[0]!);
      return importReport(session, { platform, fileName, headers: t[0]!, map, preview: previewRows(t, map, TODAY) });
    };
    await load("youtube", YOUTUBE, "Tabela.csv");
    await load("youtube", YOUTUBE, "Tabela (1).csv"); // the same report again
    await load("tiktok", TIKTOK_DAILY, "overview.csv");
    const meta = await load("instagram", META, "posts.csv");

    const sum = await analyticsSummary(session);
    expect(sum.totals.views).toBe(12500 + 2000 + 4000);
    expect(sum.totals.saves).toBe(60);
    expect(sum.totals.likes).toBe(240 + 300);
    expect(sum.byPlatform).toEqual([
      { platform: "youtube", views: 12500, posts: 2 },
      { platform: "tiktok", views: 2000, posts: 0 },
      { platform: "instagram", views: 4000, posts: 1 },
    ]);
    expect(sum.top.map((t) => t.title)).toEqual(["Pão de fermentação natural", "Corte do pão #pao", "Erros do pão caseiro"]);
    expect(sum.top[0]).toMatchObject({ contentItemId: content, engagement: null });
    expect(sum.top[1]!.engagement).toBeCloseTo((300 + 25 + 40 + 60) / 4000);
    const weekOf = (d: string) => sum.weeks.find((w) => w.start === d)!.views;
    expect(weekOf("2026-11-29").youtube).toBe(10000);
    expect(weekOf("2026-12-13")).toEqual({ youtube: 0, tiktok: 2000, instagram: 0 });
    expect(sum.weeks).toHaveLength(12);

    expect((await analyticsSummary(session, { platform: "instagram" })).totals.views).toBe(4000);

    const at = await removeImport(session, meta);
    expect((await analyticsSummary(session)).totals.views).toBe(14500);
    expect(await listImports(session)).toHaveLength(3);
    await restoreImport(session, meta, at);
    expect((await analyticsSummary(session)).totals.views).toBe(18500);
  });

  it("refuses a file with no numbers", async () => {
    const { session } = await testSession();
    const t = parseCsv("Título,Visualizações\nA,\nB,—");
    const map = guessMapping(t[0]!);
    await expect(importReport(session, { platform: "youtube", fileName: "x.csv", headers: t[0]!, map, preview: previewRows(t, map, TODAY) })).rejects.toThrow("Nenhuma linha");
  });
});
