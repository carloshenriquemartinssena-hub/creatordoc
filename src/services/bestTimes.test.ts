import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { wallTimeToUtc } from "@/lib/zoned";
import { guessMapping, importReport, previewRows } from "./repos/analytics";
import { parseCsv } from "./analytics/csv";
import { createContent } from "./repos/content";
import { createPublication, getPublication, setTargetStatus, updateTarget } from "./repos/publisher";
import { ownBestTimes, rankOwnTimes, STUDIES, windowLabel } from "./bestTimes";

const TZ = "America/Sao_Paulo";

describe("best times to post", () => {
  it("keeps every study window inside the day and in order", () => {
    for (const study of Object.values(STUDIES)) {
      for (const day of Object.values(study.windows)) {
        for (const [from, to] of day) {
          expect(from).toBeGreaterThanOrEqual(0);
          expect(to).toBeLessThanOrEqual(24 * 60);
          expect(from).toBeLessThan(to);
        }
      }
    }
    expect(windowLabel([14 * 60, 18 * 60])).toBe("14h–18h");
    expect(windowLabel([8 * 60 + 30, 10 * 60])).toBe("8h30–10h");
  });

  it("shows nothing about the person's own times with too few posts", () => {
    const at = wallTimeToUtc("2026-12-01", 18 * 60, TZ);
    expect(rankOwnTimes([{ at, views: 100 }, { at, views: 200 }], TZ)).toEqual([]);
  });

  it("ranks two-hour blocks by average views, in the person's time zone", () => {
    const post = (day: string, min: number, views: number) => ({ at: wallTimeToUtc(day, min, TZ), views });
    const best = rankOwnTimes(
      [
        post("2026-12-01", 18 * 60 + 10, 900), // Tuesday 18h–20h
        post("2026-12-08", 19 * 60 + 40, 1100),
        post("2026-12-03", 9 * 60, 300), // Thursday 8h–10h
        post("2026-12-10", 8 * 60 + 15, 500),
        post("2026-12-06", 12 * 60, 5000), // a single Sunday post does not make a block
      ],
      TZ,
    );
    expect(best).toEqual([
      { weekday: 2, window: [18 * 60, 20 * 60], posts: 2, avgViews: 1000 },
      { weekday: 4, window: [8 * 60, 10 * 60], posts: 2, avgViews: 400 },
    ]);
  });

  it("reads published destinations with the views of a linked report", async () => {
    const { session } = await testSession();
    const csv = ["Conteúdo,Título do vídeo,Horário de publicação do vídeo,Visualizações"];
    const days = ["2026-12-01", "2026-12-08", "2026-12-15", "2026-12-22", "2026-12-29"];
    for (const [i, day] of days.entries()) {
      const title = `Vídeo ${i + 1}`;
      const c = await createContent(session, { title, platforms: [{ platform: "youtube", format: "video" }] });
      const id = await createPublication(session, { contentItemId: c });
      const t = (await getPublication(session, id))!.targets[0]!;
      await updateTarget(session, id, t.id, { scheduledAt: wallTimeToUtc(day, 10 * 60, TZ) });
      await setTargetStatus(session, id, t.id, "published");
      csv.push(`v${i},${title},"Dec ${Number(day.slice(8))}, 2026",${(i + 1) * 100}`);
    }
    const table = parseCsv(csv.join("\n"));
    const map = guessMapping(table[0]!);
    await importReport(session, { platform: "youtube", fileName: "Tabela.csv", headers: table[0]!, map, preview: previewRows(table, map, "2026-12-31") });
    const own = await ownBestTimes(session, "youtube");
    expect(own.posts).toBe(5);
    expect(own.best).toEqual([{ weekday: 2, window: [10 * 60, 12 * 60], posts: 5, avgViews: 300 }]);
    expect((await ownBestTimes(session, "tiktok")).posts).toBe(0);
  });
});
