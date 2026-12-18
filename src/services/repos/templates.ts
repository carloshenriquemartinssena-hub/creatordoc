/**
 * Content templates (Phase 2, ADR 0013): a reusable starting point for a new
 * content — platforms, script skeleton, notes, length and checklist. Using a
 * template creates an ordinary content; nothing stays linked to it.
 */
import { uuidv7 } from "@/lib/ids";
import { ValidationError, type Session } from "../session";
import {
  PRIORITIES,
  cleanPlatforms,
  createContent,
  getContent,
  listTasks,
  type ContentPlatform,
  type Priority,
  type Stage,
} from "./content";

export interface Template {
  id: string;
  name: string;
  description: string;
  title: string;
  notes: string;
  script: string;
  platforms: ContentPlatform[];
  checklist: string[];
  priority: Priority;
  durationSeconds: number | null;
  usedCount: number;
  createdAt: number;
  updatedAt: number;
}

export type TemplateInput = Partial<Omit<Template, "id" | "usedCount" | "createdAt" | "updatedAt">> & { name: string };

interface Row {
  id: string;
  name: string;
  description: string;
  title: string;
  notes: string;
  script: string;
  platforms: string;
  checklist: string;
  priority: Priority;
  duration_seconds: number | null;
  used_count: number;
  created_at: number;
  updated_at: number;
}

function parseList<T>(json: string): T[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function map(r: Row): Template {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    title: r.title,
    notes: r.notes,
    script: r.script,
    platforms: parseList<ContentPlatform>(r.platforms),
    checklist: parseList<string>(r.checklist).filter((x) => typeof x === "string"),
    priority: r.priority,
    durationSeconds: r.duration_seconds,
    usedCount: r.used_count,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

const COLS = `id, name, description, title, notes, script, platforms, checklist, priority, duration_seconds,
  used_count, created_at, updated_at`;

function cleanName(name: string): string {
  const n = name.replace(/\s+/g, " ").trim();
  if (!n) throw new ValidationError("Dê um nome ao template.");
  if (n.length > 80) throw new ValidationError("Use um nome com até 80 caracteres.");
  return n;
}

function cleanChecklist(list: string[]): string[] {
  const out: string[] = [];
  for (const raw of list) {
    const t = raw.replace(/\s+/g, " ").trim().slice(0, 200);
    if (t && !out.includes(t)) out.push(t);
  }
  if (out.length > 50) throw new ValidationError("Use até 50 itens no checklist.");
  return out;
}

function cleanDuration(v: number | null | undefined): number | null {
  if (v == null) return null;
  if (!Number.isInteger(v) || v < 1 || v > 86400) throw new ValidationError("Duração inválida.");
  return v;
}

async function nameTaken(s: Session, name: string, except?: string): Promise<boolean> {
  const rows = await s.driver.select<{ n: number }>(
    "SELECT COUNT(*) AS n FROM content_templates WHERE deleted_at IS NULL AND name = ? COLLATE NOCASE AND id <> ?",
    [name, except ?? ""],
  );
  return (rows[0]?.n ?? 0) > 0;
}

export async function listTemplates(s: Session): Promise<Template[]> {
  const rows = await s.driver.select<Row>(
    `SELECT ${COLS} FROM content_templates WHERE deleted_at IS NULL ORDER BY used_count DESC, name COLLATE NOCASE`,
  );
  return rows.map(map);
}

export async function getTemplate(s: Session, id: string): Promise<Template | null> {
  const rows = await s.driver.select<Row>(`SELECT ${COLS} FROM content_templates WHERE id = ? AND deleted_at IS NULL`, [id]);
  return rows[0] ? map(rows[0]) : null;
}

export async function createTemplate(s: Session, input: TemplateInput): Promise<string> {
  const name = cleanName(input.name);
  if (await nameTaken(s, name)) throw new ValidationError("Já existe um template com esse nome.");
  const priority = input.priority ?? "none";
  if (!PRIORITIES.includes(priority)) throw new ValidationError("Prioridade inválida.");
  const now = s.now();
  const id = uuidv7(now);
  await s.driver.batch([
    {
      sql: `INSERT INTO content_templates (id, name, description, title, notes, script, platforms, checklist, priority,
              duration_seconds, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        id,
        name,
        (input.description ?? "").trim().slice(0, 500),
        (input.title ?? "").replace(/\s+/g, " ").trim().slice(0, 200),
        input.notes ?? "",
        input.script ?? "",
        JSON.stringify(cleanPlatforms(input.platforms ?? [])),
        JSON.stringify(cleanChecklist(input.checklist ?? [])),
        priority,
        cleanDuration(input.durationSeconds),
        now,
        now,
        s.deviceId,
      ],
    },
  ]);
  return id;
}

export async function updateTemplate(s: Session, id: string, patch: Partial<TemplateInput>): Promise<void> {
  const sets: string[] = [];
  const params: (string | number | null)[] = [];
  const set = (col: string, v: string | number | null) => {
    sets.push(`${col} = ?`);
    params.push(v);
  };
  if (patch.name !== undefined) {
    const name = cleanName(patch.name);
    if (await nameTaken(s, name, id)) throw new ValidationError("Já existe um template com esse nome.");
    set("name", name);
  }
  if (patch.description !== undefined) set("description", patch.description.trim().slice(0, 500));
  if (patch.title !== undefined) set("title", patch.title.replace(/\s+/g, " ").trim().slice(0, 200));
  if (patch.notes !== undefined) set("notes", patch.notes);
  if (patch.script !== undefined) set("script", patch.script);
  if (patch.platforms !== undefined) set("platforms", JSON.stringify(cleanPlatforms(patch.platforms)));
  if (patch.checklist !== undefined) set("checklist", JSON.stringify(cleanChecklist(patch.checklist)));
  if (patch.priority !== undefined) {
    if (!PRIORITIES.includes(patch.priority)) throw new ValidationError("Prioridade inválida.");
    set("priority", patch.priority);
  }
  if (patch.durationSeconds !== undefined) set("duration_seconds", cleanDuration(patch.durationSeconds));
  if (!sets.length) return;
  const now = s.now();
  await s.driver.batch([
    {
      sql: `UPDATE content_templates SET ${sets.join(", ")}, updated_at = ?, version = version + 1, device_id = ?
            WHERE id = ? AND deleted_at IS NULL`,
      params: [...params, now, s.deviceId, id],
    },
  ]);
}

export async function deleteTemplate(s: Session, id: string): Promise<number> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE content_templates SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL",
      params: [now, now, s.deviceId, id],
    },
  ]);
  return now;
}

export async function restoreTemplate(s: Session, id: string, deletedAt: number): Promise<void> {
  const [row] = await s.driver.select<{ name: string }>("SELECT name FROM content_templates WHERE id = ?", [id]);
  if (row && (await nameTaken(s, row.name, id))) throw new ValidationError("Já existe outro template com esse nome.");
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE content_templates SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at = ?",
      params: [now, s.deviceId, id, deletedAt],
    },
  ]);
}

/** Saves an existing content's shape as a template (never its dates or status). */
export async function templateFromContent(s: Session, contentId: string, name: string): Promise<string> {
  const item = await getContent(s, contentId);
  if (!item) throw new ValidationError("Este conteúdo não existe mais.");
  const tasks = await listTasks(s, contentId);
  return createTemplate(s, {
    name,
    title: "",
    description: item.description,
    notes: item.notes,
    script: item.script,
    platforms: item.platforms,
    checklist: tasks.map((t) => t.title),
    priority: item.priority,
    durationSeconds: item.durationSeconds,
  });
}

/** Creates a content from the template, in one write. */
export async function useTemplate(
  s: Session,
  templateId: string,
  input: { title?: string; stage?: Stage; seriesId?: string | null } = {},
): Promise<string> {
  const t = await getTemplate(s, templateId);
  if (!t) throw new ValidationError("Este template não existe mais.");
  const title = (input.title ?? "").trim() || t.title || t.name;
  return createContent(s, {
    title,
    stage: input.stage,
    seriesId: input.seriesId ?? null,
    priority: t.priority,
    platforms: t.platforms,
    notes: t.notes,
    script: t.script,
    durationSeconds: t.durationSeconds,
    tasks: t.checklist,
    templateId: t.id,
  });
}

/** Ready-made starting points the person can add with one click. */
export const STARTER_TEMPLATES: TemplateInput[] = [
  {
    name: "Short ou Reels rápido",
    description: "Vídeo vertical de até um minuto, com gancho no primeiro segundo.",
    platforms: [
      { platform: "youtube", format: "short" },
      { platform: "tiktok", format: "video" },
      { platform: "instagram", format: "reel" },
    ],
    durationSeconds: 45,
    script: "Gancho (0–2 s):\n\nDesenvolvimento:\n\nFinal / chamada:\n",
    checklist: ["Escrever o gancho", "Gravar na vertical", "Legendas na tela", "Capa", "Revisar no Creator Preflight"],
  },
  {
    name: "Tutorial passo a passo",
    description: "Ensina uma tarefa do começo ao fim, mostrando o resultado logo no início.",
    platforms: [{ platform: "youtube", format: "video" }],
    durationSeconds: 480,
    script: "Resultado final (mostrar primeiro):\n\nO que você vai precisar:\n\nPasso 1:\nPasso 2:\nPasso 3:\n\nErros comuns:\n\nResumo e próxima ideia:\n",
    checklist: ["Separar materiais", "Gravar tela ou bancada", "Cortes e zoom nos detalhes", "Capítulos na descrição", "Thumbnail", "Revisar no Creator Preflight"],
  },
  {
    name: "Vlog / bastidores",
    description: "Um dia, um processo ou os bastidores, com começo, meio e fim.",
    platforms: [{ platform: "youtube", format: "video" }, { platform: "instagram", format: "reel" }],
    durationSeconds: 600,
    script: "Por que hoje é diferente:\n\nMomentos:\n- \n- \n- \n\nO que ficou:\n",
    checklist: ["Lista de cenas", "B-roll", "Música com licença", "Thumbnail", "Revisar no Creator Preflight"],
  },
];
