import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { createContent, getContent, moveContent, scheduleContent, setPublishedDate } from "./content";
import { convertIdeaToContent, createIdea, listSeries, setIdeaTags, updateIdea } from "./ideas";
import { dismissGap, findGaps, listGaps, mentions, showDismissedGaps, type GapInput } from "./gaps";
import { saveProfile } from "./profile";
import {
  addEpisode,
  attachEpisode,
  createSeriesPlan,
  deleteSeries,
  detachEpisode,
  getSeries,
  listSeriesPlans,
  moveEpisode,
  orderByDate,
  reorderEpisodes,
  restoreSeries,
  seriesNotes,
  updateSeriesPlan,
} from "./series";

const TZ = "America/Sao_Paulo";

describe("Content Series Builder", () => {
  it("creates a plan, validates it and keeps names unique", async () => {
    const { session: s } = await testSession();
    const id = await createSeriesPlan(s, {
      name: "Pão em 5 dias",
      objective: "Ensinar fermentação natural",
      platform: "youtube",
      format: "video",
      cadenceDays: 7,
    });
    await expect(createSeriesPlan(s, { name: "pão em 5 DIAS" })).rejects.toThrow(/Já existe/);
    await expect(updateSeriesPlan(s, id, { cadenceDays: 0 })).rejects.toThrow(/cadência/);
    await expect(updateSeriesPlan(s, id, { format: "reel" })).rejects.toThrow(/Formato/);
    // Switching the platform drops a format the new platform lacks.
    await updateSeriesPlan(s, id, { platform: "instagram" });
    const [plan] = await listSeriesPlans(s);
    expect(plan).toMatchObject({ platform: "instagram", format: "", cadenceDays: 7, status: "active", episodes: 0 });
    // The IdeaVault series picker sees it too.
    expect((await listSeries(s)).map((x) => x.name)).toEqual(["Pão em 5 dias"]);
  });

  it("orders episodes, reorders them and moves one step at a time", async () => {
    const { session: s } = await testSession();
    const se = await createSeriesPlan(s, { name: "Série", platform: "youtube", format: "short" });
    const a = await addEpisode(s, se, "Episódio 1");
    const b = await addEpisode(s, se, "Episódio 2");
    const loose = await createContent(s, { title: "Solto" });
    await attachEpisode(s, se, loose);
    expect((await getContent(s, a))!.platforms).toEqual([{ platform: "youtube", format: "short" }]);

    let d = (await getSeries(s, se))!;
    expect(d.episodes.map((e) => e.title)).toEqual(["Episódio 1", "Episódio 2", "Solto"]);

    await reorderEpisodes(s, se, [loose, a, b]);
    d = (await getSeries(s, se))!;
    expect(d.episodes.map((e) => e.id)).toEqual([loose, a, b]);

    await moveEpisode(s, b, -1);
    expect((await getSeries(s, se))!.episodes.map((e) => e.id)).toEqual([loose, b, a]);
    await moveEpisode(s, loose, -1); // already first: nothing happens
    await expect(reorderEpisodes(s, se, [a, b])).rejects.toThrow(/mudou/);

    await detachEpisode(s, loose);
    expect((await getSeries(s, se))!.episodes.map((e) => e.id)).toEqual([b, a]);
  });

  it("puts an idea converted from a series at the end of it", async () => {
    const { session: s } = await testSession();
    const se = await createSeriesPlan(s, { name: "Série" });
    await addEpisode(s, se, "Primeiro");
    const idea = await createIdea(s, { title: "Segundo", seriesId: se });
    let d = (await getSeries(s, se))!;
    expect(d.ideas.map((i) => i.title)).toEqual(["Segundo"]);
    const c = await convertIdeaToContent(s, idea);
    d = (await getSeries(s, se))!;
    expect(d.episodes.map((e) => e.id).at(-1)).toBe(c);
    expect(d.ideas).toEqual([]);
    expect((await getContent(s, c))!.seriesPosition).toBeGreaterThan(0);
  });

  it("soft-deletes and restores a series with its episodes", async () => {
    const { session: s } = await testSession();
    const se = await createSeriesPlan(s, { name: "Série" });
    const ep = await addEpisode(s, se, "Ep");
    await deleteSeries(s, se);
    expect(await listSeriesPlans(s)).toEqual([]);
    expect((await getContent(s, ep))!.seriesName).toBeNull();
    await restoreSeries(s, se);
    expect((await getContent(s, ep))!.seriesName).toBe("Série");
  });

  it("notes cadence, idle ideas and episodes out of date order", async () => {
    const { session: s, clock } = await testSession();
    clock.set(new Date(2026, 11, 1, 10, 0));
    const se = await createSeriesPlan(s, { name: "Série", cadenceDays: 7 });
    const a = await addEpisode(s, se, "Ep 1");
    const b = await addEpisode(s, se, "Ep 2");
    await moveContent(s, a, { stage: "published" });
    await setPublishedDate(s, a, "2026-12-01");
    await scheduleContent(s, b, { date: "2026-11-28", minutes: null });

    clock.set(new Date(2026, 11, 18, 10, 0));
    let d = (await getSeries(s, se))!;
    let notes = seriesNotes(d, "2026-12-18", TZ);
    // Ep 2 is dated before Ep 1 although it comes after it.
    expect(notes.find((n) => n.kind === "order_dates")?.evidence).toContain("“Ep 2”");
    expect(orderByDate(d, TZ)).toEqual([b, a]);
    // Last dated episode 01/12 + 7 days = 08/12: ten days late, nothing upcoming.
    expect(notes.find((n) => n.kind === "cadence_late")).toMatchObject({ title: expect.stringContaining("10 dias"), action: "schedule" });

    await scheduleContent(s, b, { date: "2026-12-20", minutes: null });
    d = (await getSeries(s, se))!;
    notes = seriesNotes(d, "2026-12-18", TZ);
    expect(notes.map((n) => n.kind)).toEqual([]);

    await moveContent(s, b, { stage: "published" });
    await createIdea(s, { title: "Ep 3", seriesId: se });
    d = (await getSeries(s, se))!;
    notes = seriesNotes(d, "2026-12-18", TZ);
    expect(notes.find((n) => n.kind === "ideas_waiting")?.evidence).toContain("“Ep 3”");

    await updateSeriesPlan(s, se, { status: "paused" });
    const c = await addEpisode(s, se, "Ep 4");
    await scheduleContent(s, c, { date: "2026-12-30", minutes: null });
    notes = seriesNotes((await getSeries(s, se))!, "2026-12-18", TZ);
    expect(notes.map((n) => n.kind)).toEqual(["paused_scheduled"]);
  });
});

const base = (over: Partial<GapInput> = {}): GapInput => ({
  profile: { platforms: [], formats: [], secondaryNiches: [] },
  contents: [],
  ideas: [],
  series: [],
  now: Date.UTC(2026, 11, 18),
  ...over,
});
const card = (id: string, title: string, platform: "youtube" | "tiktok" | "instagram", format: string) => ({
  id,
  title,
  description: "",
  script: "",
  platforms: [{ platform, format }],
  stage: "backlog" as const,
});

describe("Content Gap Finder", () => {
  it("says nothing with too little data", () => {
    const g = findGaps(base({ profile: { platforms: ["tiktok"], formats: ["live"], secondaryNiches: ["viagem"] }, contents: [card("1", "a", "youtube", "video")] }));
    expect(g).toEqual([]);
  });

  it("finds platforms, formats and niches of the profile missing from the catalog", () => {
    const contents = [
      card("1", "Pão de queijo", "youtube", "video"),
      card("2", "Bolo de cenoura", "youtube", "video"),
      card("3", "Receitas veganas rápidas", "instagram", "reel"),
      card("4", "Café coado", "youtube", "short"),
      card("5", "Torta", "youtube", "video"),
    ];
    const g = findGaps(
      base({
        profile: { platforms: ["youtube", "tiktok"], formats: ["long_video", "live", "podcast"], secondaryNiches: ["receita vegana", "viagem"] },
        contents,
      }),
    );
    expect(g.map((x) => `${x.kind}:${x.subject}`)).toEqual(["platform_unused:tiktok", "format_unused:live", "niche_unexplored:viagem"]);
    expect(g[0]!.evidence).toContain("YouTube: 4");
  });

  it("matches simple plurals and multi-word niches", () => {
    expect(mentions("Receitas veganas rápidas", "receita vegana")).toBe(true);
    expect(mentions("Viagens baratas", "viagem")).toBe(false); // irregular plural: listed as a limit
    expect(mentions("Dicas de pães", "pão")).toBe(false);
    expect(mentions("Bolos fáceis", "bolo")).toBe(true);
  });

  it("finds ideas piling up, stalled series and approved ideas left waiting", () => {
    const now = Date.UTC(2026, 11, 18);
    const old = now - 40 * 86_400_000;
    const idea = (id: string, category: string, status: "new" | "approved" | "converted", updatedAt = now) => ({
      id,
      title: `Ideia ${id}`,
      description: "",
      category,
      tags: [],
      status,
      updatedAt,
    });
    const g = findGaps(
      base({
        now,
        ideas: [
          idea("1", "Doces", "new"),
          idea("2", "Doces", "approved", old),
          idea("3", "doces", "approved", old),
          idea("4", "Salgados", "new"),
          idea("5", "Salgados", "new"),
          idea("6", "Salgados", "new"),
          idea("7", "Salgados", "converted"),
          idea("8", "", "approved", old),
        ],
        series: [
          { id: "s1", name: "Parada", status: "active", episodes: 2, inProgress: 0, pendingIdeas: 1, lastPublishedAt: old, cadenceDays: 7 },
          { id: "s2", name: "Pausada", status: "paused", episodes: 2, inProgress: 0, pendingIdeas: 0, lastPublishedAt: old, cadenceDays: 7 },
          { id: "s3", name: "Em dia", status: "active", episodes: 2, inProgress: 1, pendingIdeas: 0, lastPublishedAt: old, cadenceDays: 7 },
        ],
      }),
    );
    expect(g.map((x) => `${x.kind}:${x.subject}`)).toEqual(["ideas_piling:doces", "series_stalled:s1", "ideas_idle:approved"]);
    expect(g[0]!.items).toHaveLength(3);
    expect(g[1]!.evidence).toContain("40 dias");
    expect(g[1]!.evidence).toContain("1 ideia guardada");
  });

  it("reads the real catalog, hides dismissed gaps and shows them again", async () => {
    const { session: s } = await testSession();
    await saveProfile(s, { mainNiche: "Culinária", secondaryNiches: ["viagem"], platforms: ["youtube"] });
    for (const t of ["Pão", "Bolo", "Torta"]) await createContent(s, { title: t, platforms: [{ platform: "youtube", format: "video" }] });
    const i = await createIdea(s, { title: "Café" });
    await updateIdea(s, i, { category: "Bebidas" });
    await setIdeaTags(s, i, ["manhã"]);
    await createIdea(s, { title: "Suco" });

    let r = await listGaps(s);
    expect(r.catalog).toBe(5);
    expect(r.gaps.map((g) => g.kind)).toEqual(["niche_unexplored"]);
    await dismissGap(s, r.gaps[0]!);
    r = await listGaps(s);
    expect(r).toMatchObject({ gaps: [], hidden: 1 });
    await showDismissedGaps(s);
    expect((await listGaps(s)).gaps).toHaveLength(1);
  });
});
