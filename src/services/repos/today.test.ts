import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { createContent } from "./content";
import { convertIdeaToContent, createIdea } from "./ideas";
import { getReview, runReview, setFindingState, startReview } from "./preflight";
import { buildWeek, durationLabel, preflightPulse, waitingIdea, weekProgress, weekStart, windowStatus } from "./today";

describe("Hoje: the week", () => {
  it("starts the week on Sunday or Monday", () => {
    expect(weekStart("2026-12-23", 0)).toBe("2026-12-20");
    expect(weekStart("2026-12-23", 1)).toBe("2026-12-21");
    expect(weekStart("2026-12-20", 1)).toBe("2026-12-14");
  });

  it("builds 7 days with published counts, today and the future", () => {
    const w = buildWeek("2026-12-23", 0, [{ date: "2026-12-21", published: 2, any: 3 }, { date: "2026-12-22", published: 0, any: 1 }], 4);
    expect(w.days.map((d) => d.date)).toEqual(["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26"]);
    expect(w.published).toBe(2);
    expect(w.days[1]).toMatchObject({ published: 2, active: true, future: false });
    expect(w.days[2]).toMatchObject({ published: 0, active: true });
    expect(w.days[3]).toMatchObject({ isToday: true, future: false });
    expect(w.days[4]!.future).toBe(true);
  });

  it("counts real activity from the database", async () => {
    const { session } = await testSession();
    await createIdea(session, { title: "Uma ideia" });
    const w = await weekProgress(session, 0, 3);
    expect(w.goal).toBe(3);
    expect(w.published).toBe(0);
    expect(w.days.find((d) => d.isToday)?.active).toBe(true);
  });
});

describe("Hoje: today's best window", () => {
  const windows: [number, number][] = [[840, 1080], [600, 660]];
  it("says when the next window opens, while it is open, and when it is over", () => {
    expect(windowStatus(windows, 500)).toEqual({ kind: "soon", window: [600, 660], inMinutes: 100 });
    expect(windowStatus(windows, 700)).toEqual({ kind: "soon", window: [840, 1080], inMinutes: 140 });
    expect(windowStatus(windows, 900)).toEqual({ kind: "open", window: [840, 1080], leftMinutes: 180 });
    expect(windowStatus(windows, 1100)).toEqual({ kind: "over", window: [840, 1080] });
    expect(windowStatus([], 600)).toEqual({ kind: "none" });
  });
  it("writes durations", () => {
    expect(durationLabel(160)).toBe("2h 40min");
    expect(durationLabel(120)).toBe("2h");
    expect(durationLabel(35)).toBe("35min");
  });
});

describe("Hoje: IdeaVault and Preflight", () => {
  it("brings back an idea only after a week untouched", async () => {
    const t = await testSession();
    const id = await createIdea(t.session, { title: "Pão de fermentação natural" });
    expect(await waitingIdea(t.session)).toBeNull();
    t.clock.advance(8 * 86_400_000);
    expect(await waitingIdea(t.session)).toMatchObject({ id, title: "Pão de fermentação natural", days: 8 });
    await convertIdeaToContent(t.session, id);
    expect(await waitingIdea(t.session)).toBeNull();
  });

  it("has nothing to say before the first analysis", async () => {
    const { session } = await testSession();
    expect(await preflightPulse(session)).toBeNull();
  });

  it("compares the latest analysis with the one before", async () => {
    const { session: s } = await testSession();
    const c = await createContent(s, { title: "a".repeat(120) });
    const id = await startReview(s, { subjectType: "content", subjectId: c, platform: "youtube" });
    await runReview(s, id, ["quality"]);
    const first = (await preflightPulse(s))!;
    expect(first).toMatchObject({ reviewId: id, handled: 0, problemsBefore: null });
    expect(first.problems).toBeGreaterThan(0);
    const r = (await getReview(s, id))!;
    await setFindingState(s, r.findings[0]!.id, "dismissed", "de propósito");
    expect((await preflightPulse(s))!.handled).toBe(1);
    await runReview(s, id, ["quality"]);
    const second = (await preflightPulse(s))!;
    expect(second.problemsBefore).toBe(first.problems);
  });
});
