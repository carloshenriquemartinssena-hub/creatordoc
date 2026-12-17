import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { ValidationError } from "../session";
import { addTask, createContent, deleteContent, moveContent, setPlatforms, setTaskDone } from "./content";
import { activitiesOn, allActiveDates, dailyCounts, recentActivities } from "./activities";
import { createIdea, updateIdea } from "./ideas";
import {
  backlog,
  buildInsights,
  createGoal,
  goalProgress,
  listGoals,
  listInsights,
  listWorkSessions,
  logWorkSession,
  measure,
  recordFeedback,
  removeGoal,
  removeWorkSession,
  restoreGoal,
  restoreWorkSession,
  stageTimes,
  updateGoalTarget,
  type InsightInput,
  type StageTime,
} from "./productivity";

const DAY = 86_400_000;
// testSession starts on Wednesday 2026-12-16 10:00 in São Paulo.

describe("work sessions", () => {
  it("logs, lists, removes and restores, and refuses the future", async () => {
    const { session: s } = await testSession();
    const content = await createContent(s, { title: "Vídeo de teste" });
    const id = await logWorkSession(s, { kind: "editing", minutes: 90, date: "2026-12-15", startMinutes: 14 * 60, contentId: content, note: "  corte  " });
    await logWorkSession(s, { kind: "scripting", minutes: 30, date: "2026-12-16" });

    const list = await listWorkSessions(s, "2026-12-14", "2026-12-21");
    expect(list.map((w) => w.kind)).toEqual(["scripting", "editing"]);
    expect(list[1]).toMatchObject({ contentTitle: "Vídeo de teste", minutes: 90, note: "corte", date: "2026-12-15", timeKnown: true });
    expect(list[0]!.timeKnown).toBe(false);
    expect(new Date(list[1]!.startedAt).toISOString()).toBe("2026-12-15T17:00:00.000Z");

    await expect(logWorkSession(s, { kind: "editing", minutes: 30, date: "2026-12-17" })).rejects.toThrow(ValidationError);
    await expect(logWorkSession(s, { kind: "editing", minutes: 0, date: "2026-12-16" })).rejects.toThrow(ValidationError);
    await expect(logWorkSession(s, { kind: "editing", minutes: 1441, date: "2026-12-16" })).rejects.toThrow(ValidationError);
    await expect(logWorkSession(s, { kind: "nap" as never, minutes: 10, date: "2026-12-16" })).rejects.toThrow(ValidationError);

    await removeWorkSession(s, id);
    expect(await listWorkSessions(s, "2026-12-14", "2026-12-21")).toHaveLength(1);
    await restoreWorkSession(s, id);
    expect(await listWorkSessions(s, "2026-12-14", "2026-12-21")).toHaveLength(2);
    await expect(restoreWorkSession(s, id)).rejects.toThrow(ValidationError);

    // A deleted content leaves the session in place, without a title.
    await deleteContent(s, content);
    expect((await listWorkSessions(s, "2026-12-14", "2026-12-21"))[1]!.contentTitle).toBeNull();
  });
});

describe("heatmap and feed", () => {
  it("lights up the days of work sessions and lists them in the feed", async () => {
    const { session: s } = await testSession();
    const content = await createContent(s, { title: "Episódio 12" });
    await logWorkSession(s, { kind: "editing", minutes: 95, date: "2026-12-10", contentId: content });
    await logWorkSession(s, { kind: "ideation", minutes: 20, date: "2026-12-10" });
    expect((await dailyCounts(s, "2026-12-01")).filter((c) => c.date === "2026-12-10")).toEqual([
      { date: "2026-12-10", type: "work_session", n: 2 },
    ]);
    expect(await allActiveDates(s)).toContain("2026-12-10");
    const day = await activitiesOn(s, "2026-12-10");
    expect(day.map((a) => a.title).sort()).toEqual(["Edição · Episódio 12 · 1 h 35 min", "Ideação · 20 min"]);
    expect(day[0]).toMatchObject({ type: "work_session", entityType: "session", timeKnown: false });
    expect((await recentActivities(s, 10)).some((a) => a.type === "work_session")).toBe(true);
  });
});

describe("period metrics", () => {
  it("counts only what happened inside the period", async () => {
    const { session: s, clock } = await testSession();
    clock.set(new Date(2026, 11, 7, 10, 0)); // previous week
    await createIdea(s, { title: "Ideia antiga" });
    clock.set(new Date(2026, 11, 14, 9, 0));
    await createIdea(s, { title: "Ideia 1" });
    await createIdea(s, { title: "Ideia 2" });
    const video = await createContent(s, { title: "Vídeo", stage: "scripting" });
    await setPlatforms(s, video, [{ platform: "youtube", format: "video" }, { platform: "tiktok", format: "short" }]);
    const task = await addTask(s, video, "Revisar texto");
    clock.advance(DAY);
    await moveContent(s, video, { stage: "editing" });
    await setTaskDone(s, task, true);
    await logWorkSession(s, { kind: "editing", minutes: 45, date: "2026-12-15" });
    clock.advance(DAY);
    await moveContent(s, video, { stage: "published" });
    await logWorkSession(s, { kind: "publishing", minutes: 15, date: "2026-12-16" });

    const m = await measure(s, "2026-12-13", "2026-12-20");
    expect(m).toMatchObject({
      ideasCreated: 2,
      scriptsWritten: 1,
      contentProduced: 1,
      contentPublished: 1,
      workSessions: 2,
      workMinutes: 60,
      tasksDone: 1,
    });
    expect(m.publishedByPlatform).toEqual({ youtube: 1, tiktok: 1, instagram: 0 });
    expect(m.minutesByKind).toEqual({ editing: 45, publishing: 15 });
    expect(m.activeDays).toBe(3);

    const before = await measure(s, "2026-12-06", "2026-12-13");
    expect(before).toMatchObject({ ideasCreated: 1, contentPublished: 0, workSessions: 0, activeDays: 1 });

    // Moving back and forth does not count a script twice.
    await moveContent(s, video, { stage: "scripting" });
    await moveContent(s, video, { stage: "recording" });
    expect((await measure(s, "2026-12-13", "2026-12-20")).scriptsWritten).toBe(1);
  });

  it("reports what is waiting now", async () => {
    const { session: s } = await testSession();
    const a = await createContent(s, { title: "Em roteiro", stage: "scripting" });
    await addTask(s, a, "Fazer gancho");
    await createContent(s, { title: "Em edição", stage: "editing", schedule: { date: "2026-12-20", minutes: null } });
    const idea = await createIdea(s, { title: "Aprovada" });
    await updateIdea(s, idea, { status: "approved" });
    expect(await backlog(s)).toEqual({ pendingTasks: 1, scheduledAhead: 1, inProduction: 2, approvedIdeas: 1 });
  });
});

describe("goals", () => {
  it("validates, refuses twins and soft deletes", async () => {
    const { session: s } = await testSession();
    const id = await createGoal(s, { period: "week", metric: "content_published", target: 3 });
    await createGoal(s, { period: "week", metric: "content_published", target: 1, platform: "tiktok" });
    await expect(createGoal(s, { period: "week", metric: "content_published", target: 2 })).rejects.toThrow(/igual/);
    await expect(createGoal(s, { period: "week", metric: "ideas_created", target: 2, platform: "youtube" })).rejects.toThrow(ValidationError);
    await expect(createGoal(s, { period: "week", metric: "active_days", target: 8 })).rejects.toThrow(ValidationError);
    await expect(createGoal(s, { period: "month", metric: "ideas_created", target: 0 })).rejects.toThrow(ValidationError);
    await expect(createGoal(s, { period: "month", metric: "ideas_created", target: 2.5 })).rejects.toThrow(ValidationError);
    expect(await createGoal(s, { period: "month", metric: "active_days", target: 20 })).toBeTruthy();

    await updateGoalTarget(s, id, 4);
    expect((await listGoals(s)).find((g) => g.id === id)?.target).toBe(4);
    await expect(updateGoalTarget(s, id, 0)).rejects.toThrow(ValidationError);

    await removeGoal(s, id);
    expect(await listGoals(s)).toHaveLength(2);
    // The slot is free again while the goal is removed.
    const twin = await createGoal(s, { period: "week", metric: "content_published", target: 5 });
    await removeGoal(s, twin);
    await restoreGoal(s, id);
    expect(await listGoals(s)).toHaveLength(3);
  });

  it("measures the current period and only the closed periods since the goal existed", async () => {
    const { session: s, clock } = await testSession();
    clock.set(new Date(2026, 11, 2, 10, 0)); // Wednesday, two weeks ago
    await createGoal(s, { period: "week", metric: "ideas_created", target: 2 });
    await createIdea(s, { title: "a" });
    await createIdea(s, { title: "b" });
    clock.set(new Date(2026, 11, 9, 10, 0));
    await createIdea(s, { title: "c" });
    clock.set(new Date(2026, 11, 16, 10, 0));
    await createIdea(s, { title: "d" });
    await createIdea(s, { title: "e" });
    await createIdea(s, { title: "f" });

    const [p] = await goalProgress(s, 0);
    expect(p!.current).toMatchObject({ value: 3, achieved: true, period: { start: "2026-12-13", end: "2026-12-20" } });
    expect(p!.history.map((h) => [h.period.start, h.value, h.achieved])).toEqual([
      ["2026-12-06", 1, false],
      ["2026-11-29", 2, true],
    ]);

    // Weeks starting on Monday move the boundaries.
    const [monday] = await goalProgress(s, 1);
    expect(monday!.current.period.start).toBe("2026-12-14");
  });
});

describe("stage times", () => {
  it("takes medians from the history and reports what is waiting", async () => {
    const { session: s, clock } = await testSession();
    clock.set(new Date(2026, 10, 1, 10, 0));
    const ids: string[] = [];
    for (const title of ["a", "b", "c"]) ids.push(await createContent(s, { title, stage: "scripting" }));
    clock.advance(2 * DAY);
    for (const id of ids) await moveContent(s, id, { stage: "editing" });
    clock.advance(6 * DAY);
    await moveContent(s, ids[0]!, { stage: "ready" });
    clock.advance(2 * DAY);
    await moveContent(s, ids[1]!, { stage: "ready" });
    clock.set(new Date(2026, 11, 16, 10, 0));

    const times = await stageTimes(s);
    const scripting = times.find((t) => t.stage === "scripting")!;
    const editing = times.find((t) => t.stage === "editing")!;
    const ready = times.find((t) => t.stage === "ready")!;
    expect(scripting).toMatchObject({ medianDays: 2, samples: 3, current: 0 });
    expect(editing).toMatchObject({ medianDays: 7, samples: 2, current: 1 });
    expect(editing.oldestCurrentDays).toBe(43);
    expect(ready).toMatchObject({ medianDays: null, current: 2 });
  });
});

const stage = (patch: Partial<StageTime> & Pick<StageTime, "stage">): StageTime => ({
  label: patch.stage,
  medianDays: null,
  samples: 0,
  current: 0,
  oldestCurrentDays: null,
  ...patch,
});

const base: InsightInput = {
  stages: [],
  approvedIdeas: 0,
  oldestApprovedDays: null,
  publishedRecent: 4,
  publishedBefore: 4,
  historyDays: 100,
  plannedPerWeek: null,
};

describe("insights", () => {
  it("says nothing without enough data", () => {
    expect(buildInsights(base)).toEqual([]);
    expect(buildInsights({ ...base, historyDays: 10, publishedRecent: 0, publishedBefore: 6, plannedPerWeek: 3 })).toEqual([]);
    // Two samples are not a pattern.
    expect(
      buildInsights({ ...base, stages: [stage({ stage: "editing", medianDays: 10, samples: 2 }), stage({ stage: "scripting", medianDays: 1, samples: 5 })] }),
    ).toEqual([]);
  });

  it("finds a bottleneck, stalled work, waiting ideas and a slower pace", () => {
    const out = buildInsights({
      ...base,
      stages: [
        stage({ stage: "scripting", label: "Roteirização", medianDays: 2, samples: 4 }),
        stage({ stage: "editing", label: "Edição", medianDays: 6, samples: 3, current: 1, oldestCurrentDays: 20 }),
      ],
      approvedIdeas: 7,
      oldestApprovedDays: 45,
      publishedRecent: 1,
      publishedBefore: 6,
      plannedPerWeek: 2,
    });
    expect(out.map((i) => `${i.kind}:${i.subject}`)).toEqual([
      "ideas_waiting:approved",
      "bottleneck:editing",
      "stalled:editing",
      "frequency_drop:published",
      "below_plan:2",
    ]);
    expect(out[1]!.evidence).toContain("ficar 6 dias em Edição");
    // Work waiting in "Pronto para publicar" is not called stalled.
    expect(buildInsights({ ...base, stages: [stage({ stage: "ready", current: 2, oldestCurrentDays: 60 })] })).toEqual([]);
    expect(out[3]!.evidence).toBe("1 publicação nas últimas 4 semanas, contra 6 publicações nas 4 semanas anteriores.");
  });

  it("hides a dismissed insight for 30 days", async () => {
    const { session: s, clock } = await testSession();
    for (let i = 0; i < 5; i++) {
      const id = await createIdea(s, { title: `Ideia ${i}` });
      await updateIdea(s, id, { status: "approved" });
    }
    clock.advance(31 * DAY);
    const [insight] = await listInsights(s, null);
    expect(insight?.kind).toBe("ideas_waiting");

    await recordFeedback(s, insight!, "useful");
    expect((await listInsights(s, null))[0]?.markedUseful).toBe(true);
    await recordFeedback(s, insight!, "dismissed");
    expect(await listInsights(s, null)).toEqual([]);
    clock.advance(31 * DAY);
    expect(await listInsights(s, null)).toHaveLength(1);
  });
});
