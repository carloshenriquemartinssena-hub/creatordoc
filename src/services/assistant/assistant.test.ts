import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { createContent, getContent } from "../repos/content";
import { createIdea, getIdea, listIdeas } from "../repos/ideas";
import { saveProfile } from "../repos/profile";
import { addMessage, deleteThread, listMessages, listThreads, markApplied, restoreThread, startThread, titleFrom } from "../repos/assistant";
import { applyAction, parseAnswer, previewAction, resolveRef } from "./actions";
import { buildContext, historyMessages, shortRef, systemPrompt } from "./context";

describe("Assistant conversations", () => {
  it("keeps a conversation with its turns, newest conversation first", async () => {
    const { session: s, clock } = await testSession();
    const first = await startThread(s, { role: "user", content: "Me ajuda a planejar a semana?" });
    clock.advance(1000);
    await addMessage(s, first.threadId, { role: "assistant", content: "Claro!", provider: "openrouter", model: "x/y", context: "perfil" });
    clock.advance(1000);
    const second = await startThread(s, { role: "user", content: "Outra coisa" });
    const threads = await listThreads(s);
    expect(threads.map((t) => t.id)).toEqual([second.threadId, first.threadId]);
    expect(threads[1]).toMatchObject({ title: "Me ajuda a planejar a semana?", messageCount: 2 });
    const msgs = await listMessages(s, first.threadId);
    expect(msgs.map((m) => [m.role, m.content])).toEqual([
      ["user", "Me ajuda a planejar a semana?"],
      ["assistant", "Claro!"],
    ]);
    expect(msgs[1]).toMatchObject({ provider: "openrouter", model: "x/y", context: "perfil", applied: [] });
  });

  it("deletes softly and restores the whole conversation", async () => {
    const { session: s } = await testSession();
    const t = await startThread(s, { role: "user", content: "Oi" });
    const at = await deleteThread(s, t.threadId);
    expect(await listThreads(s)).toEqual([]);
    await expect(addMessage(s, t.threadId, { role: "assistant", content: "x" })).rejects.toThrow("não existe mais");
    await restoreThread(s, t.threadId, at);
    expect((await listMessages(s, t.threadId)).length).toBe(1);
  });

  it("names a conversation after its first question", () => {
    expect(titleFrom("  Roteiro   curto  ")).toBe("Roteiro curto");
    const long = titleFrom("Quero um roteiro para um vídeo sobre como organizar a semana de gravações sem perder o ritmo");
    expect(long.length).toBeLessThanOrEqual(61);
    expect(long.endsWith("…")).toBe(true);
  });

  it("remembers applied actions once", async () => {
    const { session: s, clock } = await testSession();
    const t = await startThread(s, { role: "user", content: "Oi" });
    clock.advance(1000);
    const id = await addMessage(s, t.threadId, { role: "assistant", content: "x" });
    await markApplied(s, id, 1);
    await markApplied(s, id, 1);
    await markApplied(s, id, 0);
    expect((await listMessages(s, t.threadId))[1]!.applied).toEqual([0, 1]);
  });
});

describe("What the Assistant sends", () => {
  it("sends only the sources the person chose, with short references", async () => {
    const { session: s } = await testSession();
    await saveProfile(s, { mainNiche: "Culinária", audience: "Quem cozinha pouco" });
    const cid = await createContent(s, { title: "Pão sem sova", description: "Receita fácil", script: "Abertura…", schedule: { date: "2026-12-20", minutes: null } });
    await createIdea(s, { title: "Bolo de caneca" });

    const all = await buildContext(s, { profile: true, contents: true, ideas: true, calendar: true }, null);
    const text = all.parts.map((p) => p.text).join("\n");
    expect(all.summary).toBe("perfil, 1 conteúdo, agenda, 1 ideia");
    expect(text).toContain("Culinária");
    expect(text).toContain(`[${shortRef("c", cid)}] Pão sem sova`);
    expect(text).toContain("2026-12-20: ");
    expect(text).toContain("Bolo de caneca");
    // The script itself only goes when the content is in focus.
    expect(text).not.toContain("Abertura…");

    const none = await buildContext(s, { profile: false, contents: false, ideas: false, calendar: false }, null);
    expect(none.parts).toEqual([]);
    expect(systemPrompt(none.profile, none.parts, "2026-12-16")).toContain("não compartilhou dados");

    const focus = await buildContext(s, { profile: false, contents: false, ideas: false, calendar: false }, await getContent(s, cid));
    expect(focus.parts[0]!.text).toContain("Abertura…");
    expect(focus.summary).toBe('o conteúdo "Pão sem sova" inteiro');
  });

  it("sends the conversation in turns that start with the person and alternate", () => {
    const m = (role: "user" | "assistant", content: string) => ({ id: content, threadId: "t", role, content, provider: "", model: "", context: "", status: "done" as const, applied: [], createdAt: 0 });
    const out = historyMessages([m("assistant", "sobra"), m("user", "a"), m("assistant", "b"), m("user", "c")], "d");
    expect(out).toEqual([
      { role: "user", content: "a" },
      { role: "assistant", content: "b" },
      { role: "user", content: "c\n\nd" },
    ]);
  });
});

describe("Changes the Assistant suggests", () => {
  it("reads action blocks and keeps the text clean", () => {
    const a = parseAnswer(
      'Aqui vai.\n\n```imunixx\n{"acao":"nova_ideia","titulo":"Pão de queijo","descricao":"Versão rápida"}\n```\n\n```imunixx\n{"acao": "editar_conteudo", "ref": "c:1A2B3C4D", "campo": "roteiro", "texto": "Novo"}\n```\n```imunixx\n{"acao":"apagar_tudo"}\n```',
    );
    expect(a.text).toBe("Aqui vai.");
    expect(a.actions).toEqual([
      { kind: "new_idea", title: "Pão de queijo", description: "Versão rápida" },
      { kind: "edit_content", ref: "c:1a2b3c4d", field: "script", text: "Novo" },
    ]);
    // A block still being written is hidden, not shown as code.
    expect(parseAnswer('Texto\n```imunixx\n{"acao":"nova_').text).toBe("Texto");
  });

  it("applies a new idea, a new content and edits, only to rows that exist", async () => {
    const { session: s } = await testSession();
    await applyAction(s, { kind: "new_idea", title: "Pão de queijo", description: "Rápido" });
    expect((await listIdeas(s)).map((i) => i.title)).toEqual(["Pão de queijo"]);

    const made = await applyAction(s, { kind: "new_content", title: "Vídeo do pão", description: "d", script: "r", platform: "tiktok" });
    const c = await getContent(s, made.id);
    expect(c).toMatchObject({ title: "Vídeo do pão", script: "r", platforms: [{ platform: "tiktok", format: "video" }] });

    const ref = shortRef("c", made.id);
    expect(await resolveRef(s, ref)).toBe(made.id);
    const preview = await previewAction(s, { kind: "edit_content", ref, field: "script", text: "Roteiro novo" });
    expect(preview).toMatchObject({ before: "r", after: "Roteiro novo", problem: null });
    await applyAction(s, { kind: "edit_content", ref, field: "script", text: "Roteiro novo" });
    expect((await getContent(s, made.id))!.script).toBe("Roteiro novo");

    const ideaId = await createIdea(s, { title: "Velha" });
    await applyAction(s, { kind: "edit_idea", ref: shortRef("i", ideaId), field: "title", text: "Nova" });
    expect((await getIdea(s, ideaId))!.title).toBe("Nova");

    expect((await previewAction(s, { kind: "edit_content", ref: "c:00000000", field: "title", text: "x" })).problem).toContain("não foi encontrado");
    await expect(applyAction(s, { kind: "edit_idea", ref: "i:00000000", field: "notes", text: "x" })).rejects.toThrow("não foi encontrada");
  });
});
