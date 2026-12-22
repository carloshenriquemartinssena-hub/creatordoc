import { calendarDate, formatLabel, listBoard, PLATFORM_LABEL, STAGE_LABEL, type ContentItem } from "../repos/content";
import { IDEA_STATUS_LABEL, listIdeas, type Idea } from "../repos/ideas";
import { getProfile, LANGUAGES, type CreatorProfile } from "../repos/profile";
import type { AssistantContextChoice } from "../repos/settings";
import type { AssistantMessage } from "../repos/assistant";
import type { AiMessage, AiRequest } from "../ai/client";
import type { AiProvider } from "../ai/providers";
import { profileParts, type OutgoingPart } from "../ai/tasks";
import type { Session } from "../session";
import { addDays, localDate, parseLocalDate } from "@/lib/time";
import { zonedDate } from "@/lib/zoned";

/**
 * What the Assistant sends with a question, built from what is in the app
 * (docs/adr/0018-assistente.md). The person chooses the sources; the screen
 * shows every part before sending. Items carry short references ("c:1a2b3c4d")
 * so the AI can point at one when it suggests a change.
 */

export const CONTEXT_LABEL: Record<keyof AssistantContextChoice, string> = {
  profile: "Perfil",
  contents: "Conteúdos",
  ideas: "Ideias",
  calendar: "Agenda",
};

/** Caps, so a big catalog never becomes a huge (and costly) request. */
export const LIMITS = { contents: 60, ideas: 60, calendarDays: 30, field: 280, focus: 30_000, history: 40_000, historyTurns: 20 };

export function shortRef(kind: "c" | "i", id: string): string {
  return `${kind}:${id.replace(/-/g, "").slice(-8)}`;
}

const clip = (t: string, n: number) => {
  const one = t.replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
};

function contentLine(c: ContentItem): string {
  const platforms = c.platforms.map((p) => `${PLATFORM_LABEL[p.platform]}${p.format ? ` ${formatLabel(p.platform, p.format)}` : ""}`).join(", ");
  const day = calendarDate(c);
  const bits = [STAGE_LABEL[c.stage], platforms, day && `data ${day}`, c.script.trim() && `roteiro com ${c.script.length} caracteres`].filter(Boolean);
  const desc = c.description.trim() ? ` — ${clip(c.description, LIMITS.field)}` : "";
  return `[${shortRef("c", c.id)}] ${c.title} (${bits.join(" · ")})${desc}`;
}

function ideaLine(i: Idea): string {
  const desc = i.description.trim() ? ` — ${clip(i.description, LIMITS.field)}` : "";
  return `[${shortRef("i", i.id)}] ${i.title} (${IDEA_STATUS_LABEL[i.status]}${i.isFavorite ? ", favorita" : ""})${desc}`;
}

/** Everything about one content, for "Conteúdo em foco". */
export function focusPart(c: ContentItem): OutgoingPart {
  const lines = [
    `Referência: ${shortRef("c", c.id)}`,
    `Título: ${c.title}`,
    `Etapa: ${STAGE_LABEL[c.stage]}`,
    c.platforms.length ? `Plataformas: ${c.platforms.map((p) => PLATFORM_LABEL[p.platform]).join(", ")}` : "",
    c.description.trim() ? `Descrição:\n${c.description}` : "",
    c.script.trim() ? `Roteiro:\n${c.script}` : "Roteiro: (vazio)",
    c.notes.trim() ? `Notas:\n${c.notes}` : "",
  ].filter(Boolean);
  const text = lines.join("\n\n");
  return { label: `Conteúdo em foco: ${c.title}`, text: text.length > LIMITS.focus ? `${text.slice(0, LIMITS.focus)}…` : text };
}

export interface BuiltContext {
  parts: OutgoingPart[];
  /** Short summary for the "vai enviar" line and the saved message. */
  summary: string;
  profile: CreatorProfile;
}

export async function buildContext(s: Session, choice: AssistantContextChoice, focus: ContentItem | null): Promise<BuiltContext> {
  const profile = await getProfile(s);
  const parts: OutgoingPart[] = [];
  const said: string[] = [];
  if (choice.profile) {
    const p = profileParts(profile);
    if (p.length) {
      parts.push({ label: "Perfil do criador", text: p.map((x) => `${x.label}: ${x.text}`).join("\n") });
      said.push("perfil");
    }
  }
  const needBoard = choice.contents || choice.calendar;
  const board = needBoard ? await listBoard(s) : [];
  if (choice.contents && board.length) {
    const recent = [...board].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, LIMITS.contents);
    parts.push({
      label: `Conteúdos (${recent.length}${board.length > recent.length ? ` de ${board.length}, os mais recentes` : ""})`,
      text: recent.map(contentLine).join("\n"),
    });
    said.push(recent.length === 1 ? "1 conteúdo" : `${recent.length} conteúdos`);
  }
  if (choice.calendar) {
    const today = zonedDate(s.now(), s.tz());
    const until = localDate(addDays(parseLocalDate(today), LIMITS.calendarDays));
    const upcoming = board
      .map((c) => ({ c, day: calendarDate(c) }))
      .filter((x): x is { c: ContentItem; day: string } => !!x.day && x.day >= today && x.day <= until)
      .sort((a, b) => a.day.localeCompare(b.day));
    parts.push({
      label: `Agenda (hoje, ${today}, e os próximos ${LIMITS.calendarDays} dias)`,
      text: upcoming.length ? upcoming.map((x) => `${x.day}: [${shortRef("c", x.c.id)}] ${x.c.title} (${STAGE_LABEL[x.c.stage]})`).join("\n") : "Nada marcado.",
    });
    said.push("agenda");
  }
  if (choice.ideas) {
    const ideas = (await listIdeas(s)).filter((i) => i.status !== "archived" && i.status !== "converted").slice(0, LIMITS.ideas);
    if (ideas.length) {
      parts.push({ label: `Ideias (${ideas.length})`, text: ideas.map(ideaLine).join("\n") });
      said.push(ideas.length === 1 ? "1 ideia" : `${ideas.length} ideias`);
    }
  }
  if (focus) {
    parts.push(focusPart(focus));
    said.push(`o conteúdo "${clip(focus.title, 40)}" inteiro`);
  }
  return { parts, summary: said.join(", "), profile };
}

const ACTIONS_HELP = `Quando a pessoa pedir (ou quando ajudar muito) criar ou mudar algo no IMUNIXX, proponha a mudança com um bloco por ação, no fim da resposta, exatamente assim:

\`\`\`imunixx
{"acao": "nova_ideia", "titulo": "…", "descricao": "…"}
\`\`\`

Ações possíveis:
- {"acao": "nova_ideia", "titulo": "…", "descricao": "…"}
- {"acao": "novo_conteudo", "titulo": "…", "descricao": "…", "roteiro": "…", "plataforma": "youtube|tiktok|instagram"}
- {"acao": "editar_conteudo", "ref": "c:xxxxxxxx", "campo": "titulo|descricao|roteiro|notas", "texto": "o texto novo, completo"}
- {"acao": "editar_ideia", "ref": "i:xxxxxxxx", "campo": "titulo|descricao|notas", "texto": "o texto novo, completo"}

Use só referências que aparecem nos dados. A pessoa confere e aplica cada ação com um botão; nada muda sem ela. Não mencione o bloco no texto; explique a mudança em palavras simples.`;

export function systemPrompt(profile: CreatorProfile, parts: OutgoingPart[], today: string): string {
  const language = LANGUAGES.find((l) => l.id === profile.language)?.label ?? "Português (Brasil)";
  const data = parts.length ? parts.map((p) => `### ${p.label}\n${p.text}`).join("\n\n") : "A pessoa não compartilhou dados do app nesta pergunta.";
  return [
    "Você é o Assistente do IMUNIXX, um app de organização para criadores de conteúdo. Ajude a pensar ideias, escrever e melhorar roteiros, títulos, descrições e legendas, planejar a agenda e entender o que está no app.",
    "Escreva de forma simples, didática e direta, como quem explica para alguém que está começando. Use listas curtas quando ajudar. Pode usar **negrito** e listas com - ou 1.",
    "Nunca invente números, estatísticas, tendências, previsões de visualizações ou fatos sobre o público. Se não souber, diga. Respeite os temas que o criador quer evitar.",
    `Responda em ${language}. Hoje é ${today}.`,
    ACTIONS_HELP,
    `## Dados do IMUNIXX que a pessoa escolheu compartilhar\n\n${data}`,
  ].join("\n\n");
}

/** The conversation so far, newest last, trimmed to a size budget. */
export function historyMessages(history: AssistantMessage[], question: string): AiMessage[] {
  const out: AiMessage[] = [];
  let budget = LIMITS.history;
  for (const m of [...history].reverse().slice(0, LIMITS.historyTurns)) {
    if (!m.content.trim()) continue;
    if (m.content.length > budget) break;
    budget -= m.content.length;
    out.unshift({ role: m.role, content: m.content });
  }
  // Providers want the turns to start with the person and alternate.
  while (out.length && out[0]!.role !== "user") out.shift();
  const merged: AiMessage[] = [];
  for (const m of [...out, { role: "user" as const, content: question }]) {
    const last = merged[merged.length - 1];
    if (last && last.role === m.role) last.content = `${last.content}\n\n${m.content}`;
    else merged.push({ ...m });
  }
  return merged;
}

export function chatRequest(provider: AiProvider, model: string, system: string, messages: AiMessage[]): AiRequest {
  return { provider, model, system, messages, maxTokens: 3000, temperature: 0.7 };
}
