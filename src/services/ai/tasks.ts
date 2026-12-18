import { formatLabel, PLATFORM_LABEL } from "../repos/content";
import type { Persona } from "../repos/personas";
import { CONTENT_OBJECTIVES, LANGUAGES, type CreatorProfile } from "../repos/profile";
import { runQuality } from "../preflight/quality";
import type { FindingDraft, PreflightInputs } from "../preflight/types";
import type { AiRequest } from "./client";
import type { AiProvider } from "./providers";

/**
 * What IMUNIXX asks an AI, written out so the screen can show every word
 * that leaves the computer before anything is sent (docs/adr/0009).
 * The creator profile goes along automatically, as context.
 */

/** One labelled piece of what will be sent, for the "vai enviar" preview. */
export interface OutgoingPart {
  label: string;
  text: string;
}

export interface AiTask<T> {
  /** Short name of the job, for buttons and the consent screen. */
  name: string;
  parts: OutgoingPart[];
  system: string;
  user: string;
  maxTokens: number;
  temperature: number;
  parse(text: string, model: string): T;
}

export function request(task: AiTask<unknown>, provider: AiProvider, model: string): AiRequest {
  return {
    provider,
    model,
    system: task.system,
    messages: [{ role: "user", content: task.user }],
    maxTokens: task.maxTokens,
    temperature: task.temperature,
    json: true,
  };
}

/** Characters of everything a task sends (system + user). */
export function outgoingSize(task: AiTask<unknown>): number {
  return task.system.length + task.user.length;
}

// ─── Creator profile as context ─────────────────────────────────────────────

export function profileParts(p: CreatorProfile): OutgoingPart[] {
  const out: OutgoingPart[] = [];
  if (p.mainNiche) out.push({ label: "Nicho", text: p.mainNiche });
  if (p.secondaryNiches.length) out.push({ label: "Nichos secundários", text: p.secondaryNiches.join(", ") });
  if (p.audience) out.push({ label: "Público", text: p.audience });
  if (p.objectives.length) {
    out.push({ label: "Objetivos", text: p.objectives.map((o) => CONTENT_OBJECTIVES.find((x) => x.id === o)?.label ?? o).join(", ") });
  }
  if (p.communicationStyle) out.push({ label: "Estilo", text: p.communicationStyle });
  if (p.avoidTopics.length) out.push({ label: "Temas a evitar", text: p.avoidTopics.join(", ") });
  return out;
}

function languageName(p: CreatorProfile): string {
  return LANGUAGES.find((l) => l.id === p.language)?.label ?? "Português (Brasil)";
}

function systemPrompt(p: CreatorProfile, job: string): string {
  const context = profileParts(p)
    .map((x) => `- ${x.label}: ${x.text}`)
    .join("\n");
  return [
    "Você ajuda um criador de conteúdo a revisar um conteúdo antes de publicar. Seja concreto, honesto e curto.",
    "Nunca invente números, estatísticas, previsões de visualizações ou fatos sobre o público. Se não souber, diga que não sabe.",
    "Respeite os temas a evitar do criador.",
    `Escreva em ${languageName(p)}.`,
    context ? `Sobre o criador:\n${context}` : "O criador não preencheu o perfil.",
    job,
    "Responda apenas com um objeto JSON válido, sem texto antes ou depois.",
  ].join("\n\n");
}

function contentParts(i: PreflightInputs, withScript: boolean): OutgoingPart[] {
  const out: OutgoingPart[] = [
    { label: "Plataforma", text: `${PLATFORM_LABEL[i.platform]}${i.format ? ` · ${formatLabel(i.platform, i.format)}` : ""}` },
    { label: "Título", text: i.title },
  ];
  if (i.description.trim()) out.push({ label: "Descrição", text: i.description });
  if (withScript && i.script.trim()) out.push({ label: "Roteiro", text: i.script });
  if (i.durationSeconds) out.push({ label: "Duração", text: `${i.durationSeconds} s` });
  return out;
}

function block(parts: OutgoingPart[]): string {
  return parts.map((p) => `${p.label}:\n${p.text}`).join("\n\n");
}

// ─── Reading the answer ─────────────────────────────────────────────────────

export class AiAnswerError extends Error {}

/** The JSON object in an answer, tolerating code fences and stray text around it. */
export function extractJson(text: string): Record<string, unknown> {
  const unfenced = text.replace(/```(?:json)?/gi, "");
  const start = unfenced.indexOf("{");
  const end = unfenced.lastIndexOf("}");
  if (start < 0 || end <= start) throw new AiAnswerError("A IA respondeu fora do formato esperado. Tente de novo ou escolha outro modelo.");
  try {
    const v = JSON.parse(unfenced.slice(start, end + 1));
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new AiAnswerError("A IA respondeu fora do formato esperado. Tente de novo ou escolha outro modelo.");
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+\n/g, "\n").trim().slice(0, max) : "");
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : []);

// ─── Openings written for this script ───────────────────────────────────────

export interface Opening {
  style: string;
  text: string;
  why: string;
}

export function hookTask(i: PreflightInputs, profile: CreatorProfile, opening: string): AiTask<Opening[]> {
  const parts = [...contentParts(i, true), ...profileParts(profile).map((p) => ({ ...p, label: `Perfil: ${p.label}` }))];
  return {
    name: "Escrever aberturas para este roteiro",
    parts,
    system: systemPrompt(
      profile,
      "Tarefa: escrever 3 aberturas alternativas (os primeiros 10 a 15 segundos de fala) para o roteiro, cada uma com um estilo diferente: começar pelo resultado, começar pela dúvida do público, começar pelo erro comum. Use só o que está no roteiro: não prometa nada que o conteúdo não entrega.",
    ),
    user: `${block(contentParts(i, true))}\n\nAbertura atual (detectada):\n${opening}\n\nFormato da resposta: {"openings":[{"style":"…","text":"a fala, até 40 palavras","why":"uma frase sobre o que muda"}]}`,
    maxTokens: 900,
    temperature: 0.8,
    parse(text) {
      const out = list(extractJson(text).openings)
        .map((o) => ({ style: str(o.style, 60), text: str(o.text, 400), why: str(o.why, 240) }))
        .filter((o) => o.text);
      if (!out.length) throw new AiAnswerError("A IA não sugeriu nenhuma abertura. Tente de novo.");
      return out.slice(0, 3);
    },
  };
}

// ─── Title and description, checked by the same rules as the creator's ──────

/** Drops a candidate that would break a platform limit (an objective finding). */
function passesRules(i: PreflightInputs, field: "title" | "description", text: string): boolean {
  const r = runQuality({ ...i, [field]: text });
  return !r.findings.some((f) => f.kind === "objective" && f.field === field);
}

export function packagingTask(i: PreflightInputs, profile: CreatorProfile): AiTask<FindingDraft[]> {
  const descLabel = i.platform === "youtube" ? "descrição" : "legenda";
  return {
    name: "Sugerir títulos e descrição",
    parts: [...contentParts(i, true), ...profileParts(profile).map((p) => ({ ...p, label: `Perfil: ${p.label}` }))],
    system: systemPrompt(
      profile,
      `Tarefa: sugerir 3 títulos alternativos e uma ${descLabel} para ${PLATFORM_LABEL[i.platform]}. Títulos claros e específicos, sem caça-clique enganoso, sem prometer o que o conteúdo não mostra, sem os caracteres < e >. ${
        i.platform === "instagram" ? "No máximo 5 hashtags na legenda." : ""
      } Explique em uma frase por que cada sugestão pode funcionar melhor que a atual.`,
    ),
    user: `${block(contentParts(i, true))}\n\nFormato da resposta: {"titles":[{"text":"…","why":"…"}],"description":{"text":"…","why":"…"}}`,
    maxTokens: 1500,
    temperature: 0.7,
    parse(text, model) {
      const v = extractJson(text);
      const drafts: FindingDraft[] = [];
      list(v.titles)
        .map((t) => ({ text: str(t.text, 300).replace(/\n/g, " "), why: str(t.why, 300) }))
        .filter((t) => t.text && t.text !== i.title.trim() && passesRules(i, "title", t.text))
        .slice(0, 3)
        .forEach((t, n) =>
          drafts.push({
            analysis: "quality",
            rule: `ai.title.${n + 1}`,
            kind: "subjective",
            field: "title",
            title: "Outro título possível",
            evidence: `Sugerido por ${model} a partir do título, descrição, roteiro e perfil.`,
            why: t.why || "Uma alternativa ao título atual.",
            action: "Compare com o atual. Se preferir, edite e aplique.",
            suggestion: t.text,
            source: "ai",
          }),
        );
      const d = v.description && typeof v.description === "object" ? (v.description as Record<string, unknown>) : null;
      const desc = d ? { text: str(d.text, 6000), why: str(d.why, 300) } : null;
      if (desc?.text && desc.text !== i.description.trim() && passesRules(i, "description", desc.text)) {
        drafts.push({
          analysis: "quality",
          rule: "ai.description",
          kind: "subjective",
          field: "description",
          title: i.platform === "youtube" ? "Outra descrição possível" : "Outra legenda possível",
          evidence: `Sugerida por ${model} a partir do título, descrição, roteiro e perfil.`,
          why: desc.why || "Uma alternativa ao texto atual.",
          action: "Revise fatos e links antes de aplicar.",
          suggestion: desc.text,
          source: "ai",
        });
      }
      if (!drafts.length) throw new AiAnswerError("A IA não trouxe sugestões que respeitem os limites da plataforma. Tente de novo.");
      return drafts;
    },
  };
}

// ─── Audience persona simulation ────────────────────────────────────────────

export const PERSONA_DISCLAIMER = "Simulação feita por uma IA a partir da descrição da persona. Não é a opinião de pessoas reais nem prevê resultados.";

export function personaTask(i: PreflightInputs, profile: CreatorProfile, personas: Persona[]): AiTask<FindingDraft[]> {
  const personaParts = personas.map((p) => ({
    label: `Persona: ${p.name}`,
    text: [p.description, p.assumptions && `Suposições: ${p.assumptions}`].filter(Boolean).join("\n"),
  }));
  return {
    name: "Simular as personas do público",
    parts: [...contentParts(i, true), ...personaParts, ...profileParts(profile).map((p) => ({ ...p, label: `Perfil: ${p.label}` }))],
    system: systemPrompt(
      profile,
      "Tarefa: imaginar, com cuidado e sem exagero, como cada persona descrita reagiria a este conteúdo ao vê-lo na plataforma. Baseie-se só na descrição da persona e no conteúdo. Não invente números. Se a descrição for vaga demais para opinar, diga isso.",
    ),
    user: `${block(contentParts(i, true))}\n\n${block(personaParts)}\n\nFormato da resposta: {"reactions":[{"persona":"nome exato","wouldContinue":"sim|talvez|não","firstImpression":"…","objection":"o que faria a pessoa sair ou não clicar","suggestion":"uma mudança concreta"}]}`,
    maxTokens: 400 + 300 * personas.length,
    temperature: 0.6,
    parse(text, model) {
      const reactions = list(extractJson(text).reactions);
      const drafts: FindingDraft[] = [];
      for (const p of personas) {
        const r = reactions.find((x) => str(x.persona, 120).toLocaleLowerCase() === p.name.toLocaleLowerCase());
        if (!r) continue;
        const cont = str(r.wouldContinue, 10).toLocaleLowerCase();
        const verdict = cont.startsWith("s") ? "continuaria" : cont.startsWith("n") ? "provavelmente sairia" : "talvez continuasse";
        const first = str(r.firstImpression, 600);
        const objection = str(r.objection, 600);
        drafts.push({
          analysis: "persona",
          rule: `ai.persona.${p.id}`,
          kind: "subjective",
          field: "",
          title: `${p.name}: ${verdict}`,
          evidence: [first && `Primeira impressão: ${first}`, objection && `O que pesa contra: ${objection}`].filter(Boolean).join(" "),
          why: `${PERSONA_DISCLAIMER} Modelo: ${model}.`,
          action: str(r.suggestion, 600) || "Sem sugestão.",
          source: "ai",
        });
      }
      if (!drafts.length) throw new AiAnswerError("A IA não respondeu pelas personas escolhidas. Tente de novo.");
      return drafts;
    },
  };
}
