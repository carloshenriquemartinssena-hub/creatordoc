import { uuidv7 } from "@/lib/ids";
import type { Statement } from "../db/types";
import { ValidationError, type Session } from "../session";

/**
 * Conversations with the Assistant (docs/adr/0018-assistente.md). Stored like
 * every other entity: soft delete, version, device id, synced.
 */

export interface AssistantThread {
  id: string;
  title: string;
  messageCount: number;
  createdAt: number;
  updatedAt: number;
}

export type AssistantRole = "user" | "assistant";

export interface AssistantMessage {
  id: string;
  threadId: string;
  role: AssistantRole;
  content: string;
  provider: string;
  model: string;
  /** What went with the question, as shown before sending ("perfil, 12 conteúdos"). */
  context: string;
  status: "done" | "stopped";
  /** Indexes of the suggested actions the person already applied. */
  applied: number[];
  createdAt: number;
}

interface MessageRow {
  id: string;
  thread_id: string;
  role: AssistantRole;
  content: string;
  provider: string;
  model: string;
  context: string;
  status: "done" | "stopped";
  applied: string;
  created_at: number;
}

const MAX_MESSAGE = 200_000;

function parseApplied(raw: string): number[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n) && n >= 0) : [];
  } catch {
    return [];
  }
}

/** "Me ajuda com um roteiro sobre…" → a short title from the first question. */
export function titleFrom(question: string): string {
  const line = question.replace(/\s+/g, " ").trim();
  if (line.length <= 60) return line || "Nova conversa";
  const cut = line.slice(0, 60);
  const space = cut.lastIndexOf(" ");
  return `${(space > 30 ? cut.slice(0, space) : cut).trim()}…`;
}

export async function listThreads(s: Session): Promise<AssistantThread[]> {
  const rows = await s.driver.select<{ id: string; title: string; n: number; created_at: number; updated_at: number }>(
    `SELECT t.id, t.title, t.created_at, t.updated_at,
            (SELECT COUNT(*) FROM assistant_messages m WHERE m.thread_id = t.id AND m.deleted_at IS NULL) AS n
     FROM assistant_threads t WHERE t.deleted_at IS NULL ORDER BY t.updated_at DESC LIMIT 200`,
  );
  return rows.map((r) => ({ id: r.id, title: r.title || "Nova conversa", messageCount: r.n, createdAt: r.created_at, updatedAt: r.updated_at }));
}

export async function listMessages(s: Session, threadId: string): Promise<AssistantMessage[]> {
  const rows = await s.driver.select<MessageRow>(
    `SELECT id, thread_id, role, content, provider, model, context, status, applied, created_at
     FROM assistant_messages WHERE thread_id = ? AND deleted_at IS NULL ORDER BY created_at, id`,
    [threadId],
  );
  return rows.map((r) => ({
    id: r.id,
    threadId: r.thread_id,
    role: r.role,
    content: r.content,
    provider: r.provider,
    model: r.model,
    context: r.context,
    status: r.status,
    applied: parseApplied(r.applied),
    createdAt: r.created_at,
  }));
}

export interface NewMessage {
  role: AssistantRole;
  content: string;
  provider?: string;
  model?: string;
  context?: string;
  status?: "done" | "stopped";
}

function messageInsert(s: Session, threadId: string, m: NewMessage, now: number): { id: string; statement: Statement } {
  if (m.role !== "user" && m.role !== "assistant") throw new ValidationError("Papel inválido.");
  if (m.content.length > MAX_MESSAGE) throw new ValidationError("A mensagem passou de 200 mil caracteres.");
  if (m.role === "user" && !m.content.trim()) throw new ValidationError("Escreva uma pergunta.");
  const id = uuidv7(now);
  return {
    id,
    statement: {
      sql: `INSERT INTO assistant_messages (id, thread_id, role, content, provider, model, context, status, created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [id, threadId, m.role, m.content, m.provider ?? "", m.model ?? "", m.context ?? "", m.status ?? "done", now, now, s.deviceId],
    },
  };
}

/** A new conversation that starts with the person's first question. */
export async function startThread(s: Session, question: NewMessage): Promise<{ threadId: string; messageId: string }> {
  const now = s.now();
  const threadId = uuidv7(now);
  const { id, statement } = messageInsert(s, threadId, question, now);
  await s.driver.batch([
    {
      sql: "INSERT INTO assistant_threads (id, title, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?)",
      params: [threadId, titleFrom(question.content), now, now, s.deviceId],
    },
    statement,
  ]);
  return { threadId, messageId: id };
}

export async function addMessage(s: Session, threadId: string, m: NewMessage): Promise<string> {
  const now = s.now();
  const exists = await s.driver.select<{ id: string }>("SELECT id FROM assistant_threads WHERE id = ? AND deleted_at IS NULL", [threadId]);
  if (!exists.length) throw new ValidationError("Esta conversa não existe mais.");
  const { id, statement } = messageInsert(s, threadId, m, now);
  await s.driver.batch([
    statement,
    { sql: "UPDATE assistant_threads SET updated_at = ?, version = version + 1, device_id = ? WHERE id = ?", params: [now, s.deviceId, threadId] },
  ]);
  return id;
}

export async function renameThread(s: Session, id: string, title: string): Promise<void> {
  const clean = title.replace(/\s+/g, " ").trim().slice(0, 120);
  if (!clean) throw new ValidationError("Dê um nome à conversa.");
  const now = s.now();
  await s.driver.batch([
    { sql: "UPDATE assistant_threads SET title = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL", params: [clean, now, s.deviceId, id] },
  ]);
}

/** Soft delete of a conversation and its messages; restorable with the same instant. */
export async function deleteThread(s: Session, id: string): Promise<number> {
  const now = s.now();
  await s.driver.batch([
    { sql: "UPDATE assistant_threads SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL", params: [now, now, s.deviceId, id] },
    {
      sql: "UPDATE assistant_messages SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE thread_id = ? AND deleted_at IS NULL",
      params: [now, now, s.deviceId, id],
    },
  ]);
  return now;
}

export async function restoreThread(s: Session, id: string, deletedAt: number): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    { sql: "UPDATE assistant_threads SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at = ?", params: [now, s.deviceId, id, deletedAt] },
    {
      sql: "UPDATE assistant_messages SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE thread_id = ? AND deleted_at = ?",
      params: [now, s.deviceId, id, deletedAt],
    },
  ]);
}

/** Remembers that the person applied suggested action `index` of a message. */
export async function markApplied(s: Session, messageId: string, index: number): Promise<void> {
  const rows = await s.driver.select<{ applied: string }>("SELECT applied FROM assistant_messages WHERE id = ? AND deleted_at IS NULL", [messageId]);
  if (!rows.length) return;
  const list = parseApplied(rows[0]!.applied);
  if (list.includes(index)) return;
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE assistant_messages SET applied = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
      params: [JSON.stringify([...list, index].sort((a, b) => a - b)), now, s.deviceId, messageId],
    },
  ]);
}
