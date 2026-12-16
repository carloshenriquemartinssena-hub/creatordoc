import { describe, expect, it } from "vitest";
import { buildHeatmap, levelFor, periodSummary, streaks, thresholds } from "./heatmap";
import { testSession } from "@/test/memoryDb";
import { createIdea } from "@/services/repos/ideas";
import { dailyCounts, logManualActivity, removeActivity, recentActivities } from "@/services/repos/activities";
import { ValidationError } from "@/services/session";

const today = new Date(2026, 11, 16); // Wednesday

describe("heatmap", () => {
  it("covers exactly 365 days ending today, aligned to the week start", () => {
    const h = buildHeatmap([], today, 0);
    const cells = h.weeks.flat();
    expect(cells.filter((c) => c.inRange)).toHaveLength(365);
    expect(cells.at(-1)!.date).toBe("2026-12-16");
    expect(new Date(2026, 0, 1).getDay()).toBe(4);
    // First column starts on a Sunday.
    const [y, m, d] = h.weeks[0]![0]!.date.split("-").map(Number);
    expect(new Date(y!, m! - 1, d!).getDay()).toBe(0);
    expect(h.weeks.every((w, i) => i === h.weeks.length - 1 || w.length === 7)).toBe(true);

    const monday = buildHeatmap([], today, 1);
    const [y2, m2, d2] = monday.weeks[0]![0]!.date.split("-").map(Number);
    expect(new Date(y2!, m2! - 1, d2!).getDay()).toBe(1);
  });

  it("sums contribution types per day and counts active days", () => {
    const h = buildHeatmap(
      [
        { date: "2026-12-16", type: "idea_created", n: 2 },
        { date: "2026-12-16", type: "content_published", n: 1 },
        { date: "2026-12-01", type: "content_in_production", n: 1 },
        { date: "2025-01-01", type: "idea_created", n: 9 }, // outside the window
      ],
      today,
    );
    const day = h.weeks.flat().find((c) => c.date === "2026-12-16")!;
    expect(day.total).toBe(3);
    expect(day.byType).toEqual({ idea_created: 2, content_published: 1 });
    expect(h.total).toBe(4);
    expect(h.activeDays).toBe(2);
  });

  it("derives levels from the user's own distribution", () => {
    expect(thresholds([])).toEqual([1, 2, 3]);
    const t = thresholds([1, 1, 2, 3, 5, 8, 13, 20]);
    expect(levelFor(0, t)).toBe(0);
    expect(levelFor(20, t)).toBe(4);
    expect(t[0] < t[1] && t[1] < t[2]).toBe(true);
  });
});

describe("streaks", () => {
  it("keeps today's streak alive until the day ends and finds the best run", () => {
    const dates = ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-12-14", "2026-12-15"];
    expect(streaks(dates, today)).toEqual({ current: 2, best: 4 });
    expect(streaks([...dates, "2026-12-16"], today)).toEqual({ current: 3, best: 4 });
    expect(streaks(["2026-12-13"], today)).toEqual({ current: 0, best: 1 });
    expect(streaks([], today)).toEqual({ current: 0, best: 0 });
  });

  it("handles month and year boundaries", () => {
    expect(streaks(["2025-12-31", "2026-01-01", "2026-01-02"], new Date(2026, 0, 2)).current).toBe(3);
  });
});

describe("period summary", () => {
  it("compares this week and month with the previous ones", () => {
    const s = periodSummary(
      [
        { date: "2026-12-16", type: "idea_created", n: 2 }, // this week (Sun 13 → Wed 16)
        { date: "2026-12-13", type: "content_published", n: 1 },
        { date: "2026-12-10", type: "idea_created", n: 4 }, // last week
        { date: "2026-11-20", type: "idea_created", n: 6 }, // last month
      ],
      today,
      0,
    );
    expect(s).toMatchObject({ thisWeek: 3, lastWeek: 4, thisMonth: 7, lastMonth: 6 });
    expect(s.ideasPerWeek).toBeCloseTo(12 / 12);
  });
});

describe("activities feed the heatmap from real data", () => {
  it("counts ideas and manual entries on the right local day", async () => {
    const { session, clock } = await testSession();
    await createIdea(session, { title: "Hoje" });
    await logManualActivity(session, { type: "content_published", title: "Publiquei no TikTok", date: "2026-12-10" });
    await expect(
      logManualActivity(session, { type: "manual", title: "Futuro", date: "2026-12-17" }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(logManualActivity(session, { type: "manual", title: " " })).rejects.toBeInstanceOf(ValidationError);

    const counts = await dailyCounts(session, "2025-12-17");
    const h = buildHeatmap(counts, new Date(clock.now()));
    const flat = h.weeks.flat();
    expect(flat.find((c) => c.date === "2026-12-16")!.byType).toEqual({ idea_created: 1 });
    expect(flat.find((c) => c.date === "2026-12-10")!.byType).toEqual({ content_published: 1 });
  });

  it("lets only manual entries be removed", async () => {
    const { session } = await testSession();
    await createIdea(session, { title: "Automática" });
    await logManualActivity(session, { type: "manual", title: "Editei thumbnails" });
    const [manual, auto] = await recentActivities(session).then((a) =>
      [a.find((x) => x.entityId === null)!, a.find((x) => x.entityId !== null)!],
    );
    await removeActivity(session, manual!.id);
    await expect(removeActivity(session, auto!.id)).rejects.toBeInstanceOf(ValidationError);
    expect(await recentActivities(session)).toHaveLength(1);
  });
});
