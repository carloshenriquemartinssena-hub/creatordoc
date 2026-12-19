import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { dailyCounts } from "./activities";
import { createContent, moveContent } from "./content";
import { createIdea } from "./ideas";
import { saveProfile } from "./profile";
import { firstSteps, lastWeeks, pipelineCounts, weeklyRhythm } from "./dashboard";

describe("Overview panel numbers", () => {
  it("starts at zero with every first step open", async () => {
    const { session } = await testSession();
    const p = await pipelineCounts(session);
    expect(Object.values(p.byStage).every((n) => n === 0)).toBe(true);
    expect(p.byPlatform).toEqual({ youtube: 0, tiktok: 0, instagram: 0 });
    expect((await firstSteps(session)).every((s) => !s.done)).toBe(true);
  });

  it("counts contents per stage and platform, and ticks the steps that happened", async () => {
    const { session } = await testSession();
    await saveProfile(session, { mainNiche: "Culinária" });
    await createIdea(session, { title: "Pão de fermentação natural" });
    const a = await createContent(session, { title: "Receita 1", platforms: [{ platform: "youtube", format: "video" }, { platform: "tiktok", format: "video" }] });
    await createContent(session, { title: "Receita 2", platforms: [{ platform: "tiktok", format: "video" }], due: "2026-12-20" });
    await createContent(session, { title: "Receita 3" });
    await moveContent(session, a, { stage: "editing" });

    const p = await pipelineCounts(session);
    expect(p.byStage.editing).toBe(1);
    expect(p.byStage.backlog).toBe(2);
    expect(p.byPlatform).toEqual({ youtube: 1, tiktok: 2, instagram: 0 });
    expect(p.noPlatform).toBe(1);

    const steps = Object.fromEntries((await firstSteps(session)).map((s) => [s.id, s.done]));
    expect(steps).toEqual({ profile: true, idea: true, content: true, date: true, preflight: false, published: false });
  });

  it("groups the last weeks, current week last, from the stored activities", async () => {
    const { session, clock } = await testSession(new Date(2026, 11, 2, 10, 0).getTime());
    await createIdea(session, { title: "Antiga" }); // Wed 2 Dec
    clock.set(new Date(2026, 11, 16, 10, 0)); // Wed 16 Dec
    await createIdea(session, { title: "Nova 1" });
    await createIdea(session, { title: "Nova 2" });
    const id = await createContent(session, { title: "Vídeo" });
    await moveContent(session, id, { stage: "recording" });
    await moveContent(session, id, { stage: "published" });

    const bars = weeklyRhythm(await dailyCounts(session, "2026-01-01"), new Date(session.now()), 0, 4);
    expect(bars.map((b) => b.start)).toEqual(["2026-11-22", "2026-11-29", "2026-12-06", "2026-12-13"]);
    expect(bars.map((b) => b.ideas)).toEqual([0, 1, 0, 2]);
    expect(bars[3]!.production).toBe(1);
    expect(bars[3]!.published).toBe(1);
    expect(lastWeeks(bars, "ideas", 4)).toBe(3);
    expect(lastWeeks(bars, "ideas")).toBe(2);
  });

  it("starts weeks on Monday when asked", () => {
    const bars = weeklyRhythm([{ date: "2026-12-14", type: "idea_created", n: 3 }], new Date(2026, 11, 16), 1, 2);
    expect(bars).toEqual([
      { start: "2026-12-07", ideas: 0, production: 0, published: 0 },
      { start: "2026-12-14", ideas: 3, production: 0, published: 0 },
    ]);
  });
});
