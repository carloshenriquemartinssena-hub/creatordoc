import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { createContent, updateContent } from "../repos/content";
import { createPersona, listPersonas } from "../repos/personas";
import { addFindings, gatherInputs, getReview, runReview, startReview } from "../repos/preflight";
import { EMPTY_PROFILE, getProfile, saveProfile, type CreatorProfile } from "../repos/profile";
import type { PreflightInputs } from "../preflight/types";
import { extractJson, hookTask, outgoingSize, packagingTask, personaTask, profileParts, request } from "./tasks";

const profile: CreatorProfile = {
  ...EMPTY_PROFILE,
  mainNiche: "Culinária caseira",
  audience: "Quem cozinha no dia a dia",
  avoidTopics: ["política"],
  communicationStyle: "Direto e bem-humorado",
};

const inputs: PreflightInputs = {
  subjectType: "content",
  platform: "instagram",
  format: "reel",
  title: "Pão de queijo de liquidificador",
  description: "Receita rápida",
  script: "Hoje eu vou te mostrar o pão de queijo mais fácil da sua vida.",
  durationSeconds: 45,
  profile: { mainNiche: "Culinária caseira", secondaryNiches: [], audience: "", avoidTopics: [], language: "pt-BR" },
};

describe("AI tasks", () => {
  it("puts the creator profile in the context and lists every part that leaves", () => {
    const t = packagingTask(inputs, profile);
    expect(t.system).toContain("Nicho: Culinária caseira");
    expect(t.system).toContain("Temas a evitar: política");
    expect(t.system).toContain("Português (Brasil)");
    expect(t.system).toContain("No máximo 5 hashtags");
    expect(t.parts.map((p) => p.label)).toEqual([
      "Plataforma",
      "Título",
      "Descrição",
      "Roteiro",
      "Duração",
      "Perfil: Nicho",
      "Perfil: Público",
      "Perfil: Estilo",
      "Perfil: Temas a evitar",
    ]);
    // Everything in the preview is really in what is sent, and nothing else of the content.
    for (const p of t.parts) expect(t.system + t.user).toContain(p.text);
    expect(outgoingSize(t)).toBe(t.system.length + t.user.length);
    expect(request(t, "openrouter", "x/y")).toMatchObject({ provider: "openrouter", model: "x/y", json: true, messages: [{ role: "user" }] });
    expect(profileParts(EMPTY_PROFILE)).toEqual([]);
  });

  it("reads JSON answers wrapped in fences or text, and refuses anything else", () => {
    expect(extractJson('Claro!\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(() => extractJson("não sei")).toThrow(/formato/);
    expect(() => extractJson("[1,2]")).toThrow(/formato/);
  });

  it("keeps only suggestions that pass the platform rules", () => {
    const t = packagingTask(inputs, profile);
    const answer = JSON.stringify({
      titles: [
        { text: "Pão de queijo em 5 minutos no liquidificador", why: "Mostra o tempo" },
        { text: inputs.title, why: "igual ao atual" },
        { text: "x".repeat(10), why: "ok" },
      ],
      description: { text: "Receita #pao #queijo #facil #rapido #lanche #cafe", why: "seis hashtags" },
    });
    const drafts = t.parse(answer, "modelo-x");
    expect(drafts.map((d) => d.suggestion)).toEqual(["Pão de queijo em 5 minutos no liquidificador", "x".repeat(10)]);
    expect(drafts[0]).toMatchObject({ source: "ai", kind: "subjective", field: "title", rule: "ai.title.1" });
    expect(drafts[0]!.evidence).toContain("modelo-x");
    // A YouTube title over 100 characters never comes through.
    const yt = packagingTask({ ...inputs, platform: "youtube", format: "video" }, profile);
    expect(() => yt.parse(JSON.stringify({ titles: [{ text: "a".repeat(120) }] }), "m")).toThrow(/limites/);
  });

  it("writes openings and persona reactions labelled as simulations", () => {
    const h = hookTask(inputs, profile, "Hoje eu vou te mostrar");
    expect(h.user).toContain("Abertura atual (detectada):\nHoje eu vou te mostrar");
    expect(h.parse('{"openings":[{"style":"Resultado","text":"Olha esse pão.","why":"prova"},{"text":""}]}', "m")).toEqual([
      { style: "Resultado", text: "Olha esse pão.", why: "prova" },
    ]);

    const personas = [
      { id: "p1", name: "Ana", description: "Mãe com pouco tempo", assumptions: "", createdAt: 0, updatedAt: 0 },
      { id: "p2", name: "Rui", description: "Estudante", assumptions: "Gasta pouco", createdAt: 0, updatedAt: 0 },
    ];
    const p = personaTask(inputs, profile, personas);
    expect(p.parts.map((x) => x.label)).toContain("Persona: Rui");
    expect(p.user).toContain("Suposições: Gasta pouco");
    const drafts = p.parse(
      JSON.stringify({ reactions: [{ persona: "ana", wouldContinue: "sim", firstImpression: "Rápido!", objection: "", suggestion: "Mostre o tempo" }] }),
      "m",
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ analysis: "persona", rule: "ai.persona.p1", title: "Ana: continuaria", action: "Mostre o tempo" });
    expect(drafts[0]!.why).toContain("Não é a opinião de pessoas reais");
  });

  it("stores AI findings in the current evaluation and records the simulation as done", async () => {
    const { session: s } = await testSession();
    await saveProfile(s, { mainNiche: "Culinária caseira" });
    const c = await createContent(s, { title: "Pão de queijo", platforms: [{ platform: "youtube", format: "video" }] });
    await updateContent(s, c, { script: "Olha esse pão de queijo." });
    const id = await startReview(s, { subjectType: "content", subjectId: c, platform: "youtube" });
    await runReview(s, id);
    await createPersona(s, { name: "Ana", description: "Mãe com pouco tempo" });
    const task = personaTask(await gatherInputs(s, id), await getProfile(s), await listPersonas(s));
    const drafts = task.parse(JSON.stringify({ reactions: [{ persona: "Ana", wouldContinue: "talvez", firstImpression: "ok", suggestion: "x" }] }), "m");
    await addFindings(s, id, drafts, { analysis: "persona", reason: "Simulada com OpenRouter · m" });
    const r = (await getReview(s, id))!;
    expect(r.findings.find((f) => f.analysis === "persona")).toMatchObject({ source: "ai", title: "Ana: talvez continuasse" });
    expect(r.run!.analyses.find((a) => a.id === "persona")).toEqual({ id: "persona", ran: true, reason: "Simulada com OpenRouter · m" });
  });
});
