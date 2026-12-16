import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { activitiesOn, recentActivities } from "./activities";
import {
  addReference,
  convertIdeaToContent,
  createIdea,
  createSeries,
  deleteIdea,
  getIdea,
  ideaCounts,
  listCategories,
  listIdeas,
  listReferences,
  listSeries,
  normalizeTags,
  normalizeUrl,
  removeReference,
  restoreIdea,
  setIdeaTags,
  updateIdea,
} from "./ideas";
import { ValidationError } from "../session";

describe("IdeaVault repository", () => {
  it("creates an idea with tags and records an 'idea_created' activity", async () => {
    const { session } = await testSession();
    const id = await createIdea(session, {
      title: "  Bastidores   do setup  ",
      category: "Tutorial",
      tags: ["setup", "#Setup", "iluminação"],
    });
    const idea = await getIdea(session, id);
    expect(idea).toMatchObject({ title: "Bastidores do setup", category: "Tutorial", status: "new" });
    expect(idea?.tags).toEqual(["iluminação", "setup"]);

    const acts = await recentActivities(session);
    expect(acts).toHaveLength(1);
    expect(acts[0]).toMatchObject({ type: "idea_created", entityId: id, localDate: "2026-12-16" });
  });

  it("rejects empty titles and unknown ideas", async () => {
    const { session } = await testSession();
    await expect(createIdea(session, { title: "   " })).rejects.toBeInstanceOf(ValidationError);
    await expect(updateIdea(session, "missing", { title: "x" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("edits fields, bumps version and modification time", async () => {
    const { session, driver, clock } = await testSession();
    const id = await createIdea(session, { title: "Primeira" });
    clock.advance(60_000);
    await updateIdea(session, id, { title: "Editada", notes: "roteiro", status: "approved", isFavorite: true });
    const idea = await getIdea(session, id);
    expect(idea).toMatchObject({ title: "Editada", notes: "roteiro", status: "approved", isFavorite: true });
    expect(idea!.updatedAt).toBeGreaterThan(idea!.createdAt);
    const [row] = await driver.select<{ version: number }>("SELECT version FROM ideas WHERE id = ?", [id]);
    expect(row!.version).toBe(2);
  });

  it("replaces tags without duplicating shared tags", async () => {
    const { session, driver } = await testSession();
    const a = await createIdea(session, { title: "A", tags: ["shorts"] });
    const b = await createIdea(session, { title: "B", tags: ["Shorts", "live"] });
    await setIdeaTags(session, a, ["live"]);
    expect((await getIdea(session, a))!.tags).toEqual(["live"]);
    expect((await getIdea(session, b))!.tags).toEqual(["live", "shorts"]);
    const tags = await driver.select("SELECT * FROM tags WHERE deleted_at IS NULL");
    expect(tags).toHaveLength(2);
  });

  it("searches across title, notes, category and tags; filters by view and category", async () => {
    const { session } = await testSession();
    const a = await createIdea(session, { title: "Review do microfone", category: "Review", tags: ["áudio"] });
    await createIdea(session, { title: "Vlog em Lisboa", category: "Vlog" });
    const c = await createIdea(session, { title: "100% de desconto?", category: "Review" });
    await updateIdea(session, c, { status: "archived" });

    expect((await listIdeas(session, { search: "micro" })).map((i) => i.id)).toEqual([a]);
    expect((await listIdeas(session, { search: "ÁUDIO" })).map((i) => i.id)).toEqual([a]);
    expect((await listIdeas(session, { search: "audio" })).map((i) => i.id)).toEqual([a]);
    expect((await listIdeas(session, { search: "LISBOA" }))).toHaveLength(1);
    // LIKE wildcards in the user's term are literal.
    expect(await listIdeas(session, { search: "100%", view: "archived" })).toHaveLength(1);
    expect(await listIdeas(session, { search: "_" })).toHaveLength(0);

    expect(await listIdeas(session)).toHaveLength(2); // archived hidden from "all"
    expect(await listIdeas(session, { category: "Review" })).toHaveLength(1);
    expect(await listIdeas(session, { view: "archived" })).toHaveLength(1);
    expect(await listCategories(session)).toEqual([
      { name: "Review", n: 1 },
      { name: "Vlog", n: 1 },
    ]);

    const counts = await ideaCounts(session);
    expect(counts.all).toBe(2);
    expect(counts.byStatus.archived).toBe(1);
  });

  it("soft-deletes and restores an idea together with its tag links", async () => {
    const { session, driver, clock } = await testSession();
    const id = await createIdea(session, { title: "Temporária", tags: ["x"] });
    clock.advance(1000);
    await deleteIdea(session, id);
    expect(await getIdea(session, id)).toBeNull();
    expect(await listIdeas(session)).toHaveLength(0);
    // Tombstone kept for sync.
    const [row] = await driver.select<{ deleted_at: number }>("SELECT deleted_at FROM ideas WHERE id = ?", [id]);
    expect(row!.deleted_at).toBe(clock.now());

    clock.advance(1000);
    await restoreIdea(session, id);
    expect((await getIdea(session, id))!.tags).toEqual(["x"]);
  });

  it("keeps the activity history when an idea is deleted", async () => {
    const { session } = await testSession();
    const id = await createIdea(session, { title: "Some" });
    await deleteIdea(session, id);
    const day = await activitiesOn(session, "2026-12-16");
    expect(day.map((a) => a.title)).toEqual(["Some"]);
  });

  it("manages references and series", async () => {
    const { session } = await testSession();
    const id = await createIdea(session, { title: "Com referências" });
    const ref = await addReference(session, id, { url: "youtube.com/watch?v=1", title: "Inspiração" });
    await addReference(session, id, { note: "Ver comentários do último vídeo" });
    await expect(addReference(session, id, {})).rejects.toBeInstanceOf(ValidationError);
    let refs = await listReferences(session, id);
    expect(refs).toHaveLength(2);
    expect(refs[0]!.url).toBe("https://youtube.com/watch?v=1");
    await removeReference(session, id, ref);
    refs = await listReferences(session, id);
    expect(refs).toHaveLength(1);

    const seriesId = await createSeries(session, "Setup Tour");
    expect(await createSeries(session, "setup tour")).toBe(seriesId);
    await updateIdea(session, id, { seriesId });
    expect((await getIdea(session, id))!.seriesName).toBe("Setup Tour");
    expect(await listSeries(session)).toEqual([{ id: seriesId, name: "Setup Tour", ideaCount: 1 }]);
  });

  it("converts an idea into a planned content item exactly once", async () => {
    const { session, driver } = await testSession();
    const id = await createIdea(session, { title: "Vira vídeo", description: "Desc" });
    const contentId = await convertIdeaToContent(session, id);
    const idea = await getIdea(session, id);
    expect(idea).toMatchObject({ status: "converted", contentItemId: contentId });
    const [content] = await driver.select<{ title: string; status: string; stage: string; idea_id: string }>(
      "SELECT title, status, stage, idea_id FROM content_items WHERE id = ?",
      [contentId],
    );
    expect(content).toEqual({ title: "Vira vídeo", status: "planned", stage: "approved", idea_id: id });
    await expect(convertIdeaToContent(session, id)).rejects.toBeInstanceOf(ValidationError);
  });

  it("records every write in the sync change log with this device's id", async () => {
    const { session, driver } = await testSession();
    const id = await createIdea(session, { title: "Sync", tags: ["t"] });
    await updateIdea(session, id, { notes: "n" });
    const changes = await driver.select<{ entity: string; op: string; device_id: string }>(
      "SELECT entity, op, device_id FROM sync_changes ORDER BY seq",
    );
    expect(changes.map((c) => `${c.entity}:${c.op}`)).toEqual([
      "ideas:insert",
      "tags:insert",
      "idea_tags:insert",
      "activities:insert",
      "ideas:update",
    ]);
    expect(new Set(changes.map((c) => c.device_id))).toEqual(new Set([session.deviceId]));
  });

  it("normalises tags and urls", () => {
    expect(normalizeTags([" #A ", "a", "b  c", ""])).toEqual(["A", "b c"]);
    expect(normalizeUrl("example.com/x")).toBe("https://example.com/x");
    expect(normalizeUrl("https://x.dev")).toBe("https://x.dev");
    expect(normalizeUrl("apenas texto")).toBe("apenas texto");
  });
});
