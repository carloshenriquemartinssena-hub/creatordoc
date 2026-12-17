import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { wallTimeToUtc, zonedDate, zonedMinutes } from "@/lib/zoned";
import { activitiesOn, recentActivities } from "./activities";
import {
  addTask,
  createContent,
  deleteContent,
  deriveStatus,
  getContent,
  listAgenda,
  listBoard,
  listCalendar,
  listHistory,
  listTasks,
  listUnscheduled,
  moveContent,
  removeTask,
  restoreContent,
  scheduleContent,
  setContentStatus,
  setPlatforms,
  setPublishedDate,
  setTaskDone,
  updateContent,
} from "./content";
import { addReference, convertIdeaToContent, createIdea, getIdea, listReferences } from "./ideas";
import { libraryTotals } from "./stats";
import { ValidationError } from "../session";

const HOUR = 3_600_000;

describe("time zones", () => {
  it("converts wall time to UTC and back, including across DST", () => {
    const sp = wallTimeToUtc("2026-12-16", 9 * 60, "America/Sao_Paulo");
    expect(new Date(sp).toISOString()).toBe("2026-12-16T12:00:00.000Z");
    expect(zonedDate(sp, "America/Sao_Paulo")).toBe("2026-12-16");
    expect(zonedMinutes(sp, "America/Sao_Paulo")).toBe(540);

    // New York: EST in January, EDT in July.
    expect(new Date(wallTimeToUtc("2026-01-10", 9 * 60, "America/New_York")).toISOString()).toBe("2026-01-10T14:00:00.000Z");
    expect(new Date(wallTimeToUtc("2026-07-10", 9 * 60, "America/New_York")).toISOString()).toBe("2026-07-10T13:00:00.000Z");
    // 02:30 does not exist on 2026-03-08 in New York; it resolves after the jump.
    const skipped = wallTimeToUtc("2026-03-08", 150, "America/New_York");
    expect(zonedDate(skipped, "America/New_York")).toBe("2026-03-08");
    expect(zonedMinutes(skipped, "America/New_York")).toBe(210);
  });
});

describe("Content repository", () => {
  it("derives the calendar status from the board stage", () => {
    expect(deriveStatus("backlog", false)).toBe("idea");
    expect(deriveStatus("approved", true)).toBe("planned");
    expect(deriveStatus("recording", false)).toBe("in_production");
    expect(deriveStatus("review", false)).toBe("in_review");
    expect(deriveStatus("ready", false)).toBe("planned");
    expect(deriveStatus("ready", true)).toBe("scheduled");
    expect(deriveStatus("published", false)).toBe("published");
  });

  it("creates content with platforms, schedule and history", async () => {
    const { session } = await testSession();
    const id = await createContent(session, {
      title: "  Review   da câmera ",
      stage: "approved",
      priority: "high",
      platforms: [
        { platform: "instagram", format: "nope" },
        { platform: "youtube", format: "short" },
        { platform: "youtube", format: "video" },
      ],
      schedule: { date: "2026-12-20", minutes: 18 * 60 + 30 },
      due: "2026-12-19",
    });
    const c = await getContent(session, id);
    expect(c).toMatchObject({
      title: "Review da câmera",
      stage: "approved",
      status: "planned",
      priority: "high",
      schedule: { date: "2026-12-20", minutes: 1110 },
      due: "2026-12-19",
      publishedAt: null,
    });
    // Deduplicated, ordered, unknown formats fall back to the platform default.
    expect(c?.platforms).toEqual([
      { platform: "youtube", format: "video" },
      { platform: "instagram", format: "reel" },
    ]);
    expect(new Date(c!.scheduledAt!).toISOString()).toBe("2026-12-20T21:30:00.000Z");
    const h = await listHistory(session, id);
    expect(h.map((e) => e.field)).toEqual(["created"]);
    await expect(createContent(session, { title: "   " })).rejects.toBeInstanceOf(ValidationError);
    await expect(createContent(session, { title: "x", schedule: { date: "2026-02-30", minutes: null } })).rejects.toThrow(
      "Data inválida",
    );
  });

  it("orders cards inside a column and moves them between columns", async () => {
    const { session, clock } = await testSession();
    const a = await createContent(session, { title: "A" });
    const b = await createContent(session, { title: "B" });
    const c = await createContent(session, { title: "C" });
    const column = async () => (await listBoard(session)).filter((x) => x.stage === "backlog").map((x) => x.title);
    expect(await column()).toEqual(["A", "B", "C"]);

    await moveContent(session, c, { stage: "backlog", afterId: null, beforeId: a });
    expect(await column()).toEqual(["C", "A", "B"]);
    await moveContent(session, c, { stage: "backlog", afterId: a, beforeId: b });
    expect(await column()).toEqual(["A", "C", "B"]);

    // Exhaust the gap between A and C to force a renumbering.
    for (let i = 0; i < 60; i++) {
      clock.advance(1000);
      const items = (await listBoard(session)).filter((x) => x.stage === "backlog");
      const ia = items.findIndex((x) => x.id === a);
      await moveContent(session, b, { stage: "backlog", afterId: a, beforeId: items[ia + 1]!.id === b ? items[ia + 2]?.id : items[ia + 1]!.id });
    }
    const order = await column();
    expect(order[0]).toBe("A");
    expect(order[1]).toBe("B");
    expect(new Set(order).size).toBe(3);

    await moveContent(session, a, { stage: "scripting" });
    const moved = await getContent(session, a);
    expect(moved).toMatchObject({ stage: "scripting", status: "in_production" });
    const h = await listHistory(session, a);
    expect(h.slice(0, 2).map((e) => [e.field, e.oldValue, e.newValue])).toEqual([
      ["status", "idea", "in_production"],
      ["stage", "backlog", "scripting"],
    ]);
  });

  it("records production once per content per day and retracts a mistaken publication", async () => {
    const { session, clock } = await testSession();
    const id = await createContent(session, { title: "Vlog" });
    await moveContent(session, id, { stage: "scripting" });
    await moveContent(session, id, { stage: "recording" });
    await moveContent(session, id, { stage: "editing" });
    let acts = await recentActivities(session);
    expect(acts.filter((a) => a.type === "content_in_production")).toHaveLength(1);

    clock.advance(24 * HOUR);
    await moveContent(session, id, { stage: "recording" });
    acts = await recentActivities(session);
    expect(acts.filter((a) => a.type === "content_in_production")).toHaveLength(2);

    await moveContent(session, id, { stage: "published" });
    let c = await getContent(session, id);
    expect(c).toMatchObject({ stage: "published", status: "published", publishedAt: clock.now() });
    expect((await activitiesOn(session, "2026-12-17")).map((a) => a.type)).toContain("content_published");
    expect((await libraryTotals(session)).contentPublished).toBe(1);

    // Dragged back: it was not published after all.
    await moveContent(session, id, { stage: "ready" });
    c = await getContent(session, id);
    expect(c).toMatchObject({ stage: "ready", status: "planned", publishedAt: null });
    expect((await recentActivities(session)).some((a) => a.type === "content_published")).toBe(false);

    // Published again later: exactly one publication activity.
    clock.advance(HOUR);
    await setContentStatus(session, id, "published");
    expect((await recentActivities(session)).filter((a) => a.type === "content_published")).toHaveLength(1);
  });

  it("lets the publication day be corrected, never into the future", async () => {
    const { session } = await testSession();
    const id = await createContent(session, { title: "Short", stage: "published" });
    await setPublishedDate(session, id, "2026-12-14");
    const c = await getContent(session, id);
    expect(new Date(c!.publishedAt!).getDate()).toBe(14);
    expect((await activitiesOn(session, "2026-12-14")).map((a) => a.type)).toEqual(["content_published"]);
    expect(await activitiesOn(session, "2026-12-16")).toEqual([]);
    await expect(setPublishedDate(session, id, "2026-12-17")).rejects.toThrow("futuro");
    const draft = await createContent(session, { title: "Rascunho" });
    await expect(setPublishedDate(session, draft, "2026-12-10")).rejects.toThrow("publicados");
  });

  it("maps calendar statuses to stages, including cancel and un-cancel", async () => {
    const { session } = await testSession();
    const id = await createContent(session, { title: "Live", stage: "editing" });
    await expect(setContentStatus(session, id, "scheduled")).rejects.toThrow("Defina uma data");
    await scheduleContent(session, id, { date: "2026-12-22", minutes: null });
    await setContentStatus(session, id, "scheduled");
    expect(await getContent(session, id)).toMatchObject({ stage: "ready", status: "scheduled" });

    await setContentStatus(session, id, "cancelled");
    expect(await getContent(session, id)).toMatchObject({ stage: "ready", status: "cancelled" });
    expect((await listBoard(session)).map((c) => c.id)).not.toContain(id);
    expect((await listBoard(session, { includeCancelled: true })).map((c) => c.id)).toContain(id);
    // Unscheduling keeps it cancelled.
    await scheduleContent(session, id, null);
    expect((await getContent(session, id))?.status).toBe("cancelled");

    await setContentStatus(session, id, "in_production");
    expect(await getContent(session, id)).toMatchObject({ stage: "scripting", status: "in_production" });
    await setContentStatus(session, id, "planned");
    expect(await getContent(session, id)).toMatchObject({ stage: "approved", status: "planned" });
  });

  it("schedules, lists by calendar day and keeps all-day items on their day", async () => {
    const { session, driver, clock } = await testSession();
    const timed = await createContent(session, { title: "Timed", schedule: { date: "2026-12-20", minutes: 23 * 60 } });
    const allDay = await createContent(session, { title: "AllDay", schedule: { date: "2026-12-21", minutes: null } });
    await createContent(session, { title: "Loose" });
    const published = await createContent(session, { title: "Pub", stage: "published" });

    const range = await listCalendar(session, "2026-12-14", "2026-12-21");
    expect(range.map((c) => c.title)).toEqual(["Pub", "Timed", "AllDay"]);
    expect((await listUnscheduled(session)).map((c) => c.title)).toEqual(["Loose"]);

    // Same database read from another zone: the timed item follows the clock,
    // the all-day item stays on the day it was planned for.
    const tokyo = { driver, deviceId: session.deviceId, now: clock.now, tz: () => "Asia/Tokyo" };
    const t = await getContent(tokyo, timed);
    expect(t?.schedule).toEqual({ date: "2026-12-21", minutes: 11 * 60 });
    expect((await getContent(tokyo, allDay))?.schedule).toEqual({ date: "2026-12-21", minutes: null });

    await scheduleContent(session, timed, { date: "2026-12-24", minutes: 9 * 60 });
    expect((await getContent(session, timed))?.schedule).toEqual({ date: "2026-12-24", minutes: 540 });
    const hist = await listHistory(session, timed);
    expect(hist[0]).toMatchObject({ field: "schedule", oldValue: "2026-12-20 23:00", newValue: "2026-12-24 09:00" });

    await expect(scheduleContent(session, published, { date: "2026-12-30", minutes: null })).rejects.toThrow("já foi publicado");

    const upcoming = await listAgenda(session, "2026-12-17", "upcoming");
    expect(upcoming.map((c) => c.title)).toEqual(["AllDay", "Timed"]);
    const past = await listAgenda(session, "2026-12-17", "past");
    expect(past.map((c) => c.title)).toEqual(["Pub"]);
  });

  it("filters by platform and edits platforms with history", async () => {
    const { session } = await testSession();
    const id = await createContent(session, { title: "Multi", platforms: [{ platform: "youtube", format: "video" }] });
    await createContent(session, { title: "Only IG", platforms: [{ platform: "instagram", format: "post" }] });
    expect((await listBoard(session, { platform: "youtube" })).map((c) => c.title)).toEqual(["Multi"]);

    await setPlatforms(session, id, [
      { platform: "youtube", format: "short" },
      { platform: "tiktok", format: "video" },
    ]);
    expect((await getContent(session, id))?.platforms).toEqual([
      { platform: "youtube", format: "short" },
      { platform: "tiktok", format: "video" },
    ]);
    await setPlatforms(session, id, [{ platform: "tiktok", format: "video" }]);
    expect((await getContent(session, id))?.platforms).toEqual([{ platform: "tiktok", format: "video" }]);
    expect((await listBoard(session, { platform: "youtube" })).map((c) => c.title)).toEqual([]);
    const h = await listHistory(session, id);
    expect(h[0]).toMatchObject({ field: "platforms", oldValue: "youtube:short,tiktok:video", newValue: "tiktok:video" });
  });

  it("manages subtasks and their counts", async () => {
    const { session } = await testSession();
    const id = await createContent(session, { title: "Tutorial" });
    const t1 = await addTask(session, id, "Roteiro");
    await addTask(session, id, "  Gravar   b-roll ");
    await setTaskDone(session, t1, true);
    expect((await listTasks(session, id)).map((t) => [t.title, t.done])).toEqual([
      ["Roteiro", true],
      ["Gravar b-roll", false],
    ]);
    expect(await getContent(session, id)).toMatchObject({ tasksTotal: 2, tasksDone: 1 });
    await removeTask(session, t1);
    expect(await getContent(session, id)).toMatchObject({ tasksTotal: 1, tasksDone: 0 });
    await expect(addTask(session, id, " ")).rejects.toBeInstanceOf(ValidationError);
    expect((await listHistory(session, id)).map((e) => e.field)).toEqual([
      "task_removed",
      "task_done",
      "task_added",
      "task_added",
      "created",
    ]);
  });

  it("updates fields with history only for meaningful changes", async () => {
    const { session } = await testSession();
    const id = await createContent(session, { title: "Antes" });
    await updateContent(session, id, { title: "Depois", description: "texto", notes: "notas", priority: "urgent", due: "2026-12-18" });
    const c = await getContent(session, id);
    expect(c).toMatchObject({ title: "Depois", description: "texto", notes: "notas", priority: "urgent", due: "2026-12-18" });
    const fields = (await listHistory(session, id)).map((e) => e.field);
    expect(fields).toEqual(expect.arrayContaining(["title", "priority", "due", "created"]));
    expect(fields).toHaveLength(4);
    await updateContent(session, id, { title: "Depois" });
    expect(await listHistory(session, id)).toHaveLength(4);
    await expect(updateContent(session, id, { due: "18/12/2026" })).rejects.toThrow("Prazo inválido");
  });

  it("converts an idea, then unlinks and relinks it on delete and restore", async () => {
    const { session } = await testSession();
    const ideaId = await createIdea(session, { title: "Ideia boa", description: "gancho" });
    await addReference(session, ideaId, { url: "exemplo.com/a", title: "Ref" });
    const contentId = await convertIdeaToContent(session, ideaId);
    const c = await getContent(session, contentId);
    expect(c).toMatchObject({ title: "Ideia boa", description: "gancho", stage: "approved", status: "planned", ideaId });
    expect((await listBoard(session)).map((x) => x.id)).toEqual([contentId]);
    const refs = await session.driver.select<{ url: string }>(
      "SELECT url FROM reference_links WHERE owner_type = 'content' AND owner_id = ?",
      [contentId],
    );
    expect(refs).toEqual([{ url: "https://exemplo.com/a" }]);
    expect(await listReferences(session, ideaId)).toHaveLength(1);

    await deleteContent(session, contentId);
    expect(await getContent(session, contentId)).toBeNull();
    expect(await getIdea(session, ideaId)).toMatchObject({ status: "approved", contentItemId: null });

    await restoreContent(session, contentId);
    expect(await getContent(session, contentId)).not.toBeNull();
    expect(await getIdea(session, ideaId)).toMatchObject({ status: "converted", contentItemId: contentId });
  });

  it("writes every change to the sync log", async () => {
    const { session, driver } = await testSession();
    const id = await createContent(session, { title: "Sync", platforms: [{ platform: "youtube", format: "video" }] });
    await moveContent(session, id, { stage: "recording" });
    const rows = await driver.select<{ entity: string; op: string }>("SELECT entity, op FROM sync_changes WHERE entity_id = ?", [id]);
    expect(rows.map((r) => r.op)).toEqual(["insert", "update"]);
  });
});

describe("content export", () => {
  it("exports content as CSV with local days for all-day plans", async () => {
    const { session } = await testSession();
    await createContent(session, {
      title: 'Vídeo "A", com vírgula',
      platforms: [{ platform: "youtube", format: "short" }],
      schedule: { date: "2026-12-21", minutes: null },
      due: "2026-12-20",
    });
    const { buildContentCsv } = await import("../export");
    const csv = await buildContentCsv(session);
    const [head, row] = csv.replace(/^\uFEFF/, "").split("\r\n");
    expect(head).toContain("titulo,descricao");
    expect(row).toContain('"Vídeo ""A"", com vírgula"');
    expect(row).toContain("youtube (short)");
    expect(row).toContain("2026-12-21");
    expect(row).toContain("2026-12-20");
  });
});
