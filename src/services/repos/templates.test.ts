import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { addTask, createContent, getContent, listTasks, updateContent } from "./content";
import {
  STARTER_TEMPLATES,
  createTemplate,
  deleteTemplate,
  getTemplate,
  listTemplates,
  restoreTemplate,
  templateFromContent,
  updateTemplate,
  useTemplate,
} from "./templates";
import { ValidationError } from "../session";

describe("content templates", () => {
  it("creates a content with everything the template carries, in one write", async () => {
    const { session } = await testSession();
    const id = await createTemplate(session, {
      name: "Receita curta",
      title: "Receita de ",
      script: "Gancho:\nPassos:",
      notes: "Luz natural",
      platforms: [{ platform: "instagram", format: "reel" }, { platform: "tiktok", format: "video" }],
      checklist: ["Comprar ingredientes", "  Gravar  ", "Gravar", ""],
      priority: "high",
      durationSeconds: 50,
    });
    const contentId = await useTemplate(session, id, { title: "Bolo de cenoura" });
    const c = (await getContent(session, contentId))!;
    expect(c).toMatchObject({ title: "Bolo de cenoura", script: "Gancho:\nPassos:", notes: "Luz natural", priority: "high", durationSeconds: 50 });
    expect(c.platforms.map((p) => p.platform)).toEqual(["tiktok", "instagram"]);
    expect((await listTasks(session, contentId)).map((t) => t.title)).toEqual(["Comprar ingredientes", "Gravar"]);
    expect((await getTemplate(session, id))!.usedCount).toBe(1);
  });

  it("falls back to the template's title or name when none is typed", async () => {
    const { session } = await testSession();
    const a = await createTemplate(session, { name: "Vlog" });
    const b = await createTemplate(session, { name: "Live", title: "Live de sexta" });
    expect((await getContent(session, await useTemplate(session, a)))!.title).toBe("Vlog");
    expect((await getContent(session, await useTemplate(session, b, { title: "  " })))!.title).toBe("Live de sexta");
  });

  it("saves a content's shape as a template, without dates or status", async () => {
    const { session } = await testSession();
    const c = await createContent(session, { title: "Ep 1", platforms: [{ platform: "youtube", format: "video" }] });
    await updateContent(session, c, { script: "Abertura", durationSeconds: 300 });
    await addTask(session, c, "Thumbnail");
    const t = (await getTemplate(session, await templateFromContent(session, c, "Episódio padrão")))!;
    expect(t).toMatchObject({ name: "Episódio padrão", script: "Abertura", durationSeconds: 300, checklist: ["Thumbnail"], title: "" });
    expect(t.platforms).toEqual([{ platform: "youtube", format: "video" }]);
  });

  it("keeps names unique and validates input", async () => {
    const { session } = await testSession();
    await createTemplate(session, { name: "Tutorial" });
    await expect(createTemplate(session, { name: "tutorial" })).rejects.toBeInstanceOf(ValidationError);
    await expect(createTemplate(session, { name: "  " })).rejects.toBeInstanceOf(ValidationError);
    await expect(createTemplate(session, { name: "X", durationSeconds: 0 })).rejects.toBeInstanceOf(ValidationError);
    const id = await createTemplate(session, { name: "Outro" });
    await expect(updateTemplate(session, id, { name: "TUTORIAL" })).rejects.toBeInstanceOf(ValidationError);
    await updateTemplate(session, id, { checklist: ["a", "b"], platforms: [{ platform: "youtube", format: "short" }] });
    expect((await getTemplate(session, id))!.checklist).toEqual(["a", "b"]);
  });

  it("deletes softly and restores", async () => {
    const { session } = await testSession();
    const id = await createTemplate(session, { name: "Vlog" });
    const when = await deleteTemplate(session, id);
    expect(await listTemplates(session)).toEqual([]);
    await expect(useTemplate(session, id)).rejects.toBeInstanceOf(ValidationError);
    await restoreTemplate(session, id, when);
    expect((await listTemplates(session)).map((t) => t.name)).toEqual(["Vlog"]);
  });

  it("ships starter templates that are all valid", async () => {
    const { session } = await testSession();
    for (const t of STARTER_TEMPLATES) await createTemplate(session, t);
    const list = await listTemplates(session);
    expect(list).toHaveLength(STARTER_TEMPLATES.length);
    for (const t of list) expect(t.checklist.length).toBeGreaterThan(0);
    // Formats survive as written (not silently replaced by a default).
    const short = list.find((t) => t.name.startsWith("Short"))!;
    expect(short.platforms).toContainEqual({ platform: "instagram", format: "reel" });
  });
});
