import { createContent, getContent, updateContent, PLATFORM_FORMATS, PLATFORMS, type Platform } from "../repos/content";
import { createIdea, getIdea, updateIdea } from "../repos/ideas";
import { ValidationError, type Session } from "../session";

/**
 * Changes the Assistant may suggest (docs/adr/0018-assistente.md). The AI
 * writes them as ```imunixx blocks; the screen shows each one and applies it
 * only when the person taps the button. Nothing is ever deleted this way.
 */

export type ContentField = "title" | "description" | "script" | "notes";
export type IdeaField = "title" | "description" | "notes";

export type AssistantAction =
  | { kind: "new_idea"; title: string; description: string }
  | { kind: "new_content"; title: string; description: string; script: string; platform: Platform | null }
  | { kind: "edit_content"; ref: string; field: ContentField; text: string }
  | { kind: "edit_idea"; ref: string; field: IdeaField; text: string };

export const FIELD_LABEL: Record<ContentField, string> = {
  title: "título",
  description: "descrição",
  script: "roteiro",
  notes: "notas",
};

const CONTENT_FIELDS: Record<string, ContentField> = { titulo: "title", descricao: "description", roteiro: "script", notas: "notes" };
const IDEA_FIELDS: Record<string, IdeaField> = { titulo: "title", descricao: "description", notas: "notes" };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const plain = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

function readAction(v: Record<string, unknown>): AssistantAction | null {
  const kind = plain(str(v.acao ?? v.action, 40));
  if (kind === "nova_ideia") {
    const title = str(v.titulo ?? v.title, 200).replace(/\s+/g, " ");
    return title ? { kind: "new_idea", title, description: str(v.descricao ?? v.description, 4000) } : null;
  }
  if (kind === "novo_conteudo") {
    const title = str(v.titulo ?? v.title, 200).replace(/\s+/g, " ");
    const p = plain(str(v.plataforma ?? v.platform, 20));
    const platform = (PLATFORMS as readonly string[]).includes(p) ? (p as Platform) : null;
    return title ? { kind: "new_content", title, description: str(v.descricao ?? v.description, 6000), script: str(v.roteiro ?? v.script, 100_000), platform } : null;
  }
  if (kind === "editar_conteudo" || kind === "editar_ideia") {
    const ref = str(v.ref, 20).toLowerCase();
    const text = typeof v.texto === "string" ? v.texto : typeof v.text === "string" ? v.text : "";
    const field = plain(str(v.campo ?? v.field, 20));
    if (kind === "editar_conteudo") {
      const f = CONTENT_FIELDS[field];
      if (!/^c:[0-9a-f]{8}$/.test(ref) || !f) return null;
      if (f === "title" && !text.trim()) return null;
      return { kind: "edit_content", ref, field: f, text: f === "title" ? text.replace(/\s+/g, " ").trim().slice(0, 200) : text.trim().slice(0, 100_000) };
    }
    const f = IDEA_FIELDS[field];
    if (!/^i:[0-9a-f]{8}$/.test(ref) || !f) return null;
    if (f === "title" && !text.trim()) return null;
    return { kind: "edit_idea", ref, field: f, text: f === "title" ? text.replace(/\s+/g, " ").trim().slice(0, 200) : text.trim().slice(0, 20_000) };
  }
  return null;
}

export interface ParsedAnswer {
  /** The answer without the action blocks. */
  text: string;
  actions: AssistantAction[];
}

/** Splits an answer into its text and the actions it suggests. Tolerates a block still being written. */
export function parseAnswer(answer: string): ParsedAnswer {
  const actions: AssistantAction[] = [];
  const text = answer
    .replace(/```imunixx[^\n]*\n([\s\S]*?)(```|$)/g, (_all, body: string) => {
      try {
        const v = JSON.parse(body.trim());
        for (const item of Array.isArray(v) ? v : [v]) {
          if (item && typeof item === "object") {
            const a = readAction(item as Record<string, unknown>);
            if (a) actions.push(a);
          }
        }
      } catch {
        // Unfinished or malformed: shown as nothing rather than as code.
      }
      return "";
    })
    .trim();
  return { text, actions: actions.slice(0, 10) };
}

/** The full id behind a short reference ("c:1a2b3c4d"), when exactly one row matches. */
export async function resolveRef(s: Session, ref: string): Promise<string | null> {
  const m = /^([ci]):([0-9a-f]{8})$/.exec(ref);
  if (!m) return null;
  const table = m[1] === "c" ? "content_items" : "ideas";
  const tail = m[2]!;
  // ids are UUIDv7 text with hyphens: the last 8 hex digits are the end of the string.
  const rows = await s.driver.select<{ id: string }>(`SELECT id FROM ${table} WHERE deleted_at IS NULL AND substr(replace(id, '-', ''), -8) = ? LIMIT 2`, [tail]);
  return rows.length === 1 ? rows[0]!.id : null;
}

export interface ActionPreview {
  /** "Criar a ideia", "Trocar o roteiro de …" */
  title: string;
  /** What is there now, for an edit. */
  before: string | null;
  after: string;
  /** Why it can't be applied (the item is gone…). */
  problem: string | null;
}

export async function previewAction(s: Session, a: AssistantAction): Promise<ActionPreview> {
  switch (a.kind) {
    case "new_idea":
      return { title: `Nova ideia: ${a.title}`, before: null, after: a.description, problem: null };
    case "new_content":
      return { title: `Novo conteúdo: ${a.title}`, before: null, after: [a.description, a.script && `Roteiro:\n${a.script}`].filter(Boolean).join("\n\n"), problem: null };
    case "edit_content": {
      const id = await resolveRef(s, a.ref);
      const c = id ? await getContent(s, id) : null;
      if (!c) return { title: `Mudar ${FIELD_LABEL[a.field]} de um conteúdo`, before: null, after: a.text, problem: "Esse conteúdo não foi encontrado (pode ter sido apagado)." };
      return { title: `Mudar ${FIELD_LABEL[a.field]} de "${c.title}"`, before: c[a.field], after: a.text, problem: null };
    }
    case "edit_idea": {
      const id = await resolveRef(s, a.ref);
      const i = id ? await getIdea(s, id) : null;
      if (!i) return { title: `Mudar ${FIELD_LABEL[a.field]} de uma ideia`, before: null, after: a.text, problem: "Essa ideia não foi encontrada (pode ter sido apagada)." };
      return { title: `Mudar ${FIELD_LABEL[a.field]} da ideia "${i.title}"`, before: i[a.field], after: a.text, problem: null };
    }
  }
}

export interface Applied {
  kind: "idea" | "content";
  id: string;
}

export async function applyAction(s: Session, a: AssistantAction): Promise<Applied> {
  switch (a.kind) {
    case "new_idea":
      return { kind: "idea", id: await createIdea(s, { title: a.title, description: a.description }) };
    case "new_content": {
      const format = a.platform ? PLATFORM_FORMATS[a.platform][0]!.id : "";
      const id = await createContent(s, {
        title: a.title,
        description: a.description,
        script: a.script,
        platforms: a.platform ? [{ platform: a.platform, format }] : [],
      });
      return { kind: "content", id };
    }
    case "edit_content": {
      const id = await resolveRef(s, a.ref);
      if (!id) throw new ValidationError("Esse conteúdo não foi encontrado (pode ter sido apagado).");
      await updateContent(s, id, { [a.field]: a.text });
      return { kind: "content", id };
    }
    case "edit_idea": {
      const id = await resolveRef(s, a.ref);
      if (!id) throw new ValidationError("Essa ideia não foi encontrada (pode ter sido apagada).");
      await updateIdea(s, id, { [a.field]: a.text });
      return { kind: "idea", id };
    }
  }
}
