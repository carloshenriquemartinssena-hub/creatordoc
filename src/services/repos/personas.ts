import { uuidv7 } from "@/lib/ids";
import { ValidationError, type Session } from "../session";
import type { CreatorProfile } from "./profile";

/**
 * Audience personas (plan §4.5). Written by the creator; the app only proposes a
 * first draft from the profile. They feed labelled simulations, never research.
 */

export interface Persona {
  id: string;
  name: string;
  description: string;
  assumptions: string;
  createdAt: number;
  updatedAt: number;
}

interface Row {
  id: string;
  name: string;
  description: string;
  assumptions: string;
  created_at: number;
  updated_at: number;
}

export const MAX_PERSONAS = 8;

export async function listPersonas(s: Session): Promise<Persona[]> {
  const rows = await s.driver.select<Row>(
    "SELECT id, name, description, assumptions, created_at, updated_at FROM personas WHERE deleted_at IS NULL ORDER BY created_at",
  );
  return rows.map((r) => ({ id: r.id, name: r.name, description: r.description, assumptions: r.assumptions, createdAt: r.created_at, updatedAt: r.updated_at }));
}

export interface PersonaInput {
  name: string;
  description?: string;
  assumptions?: string;
}

function clean(input: PersonaInput) {
  const name = input.name.replace(/\s+/g, " ").trim();
  if (!name) throw new ValidationError("Dê um nome à persona.");
  if (name.length > 60) throw new ValidationError("Use um nome com até 60 caracteres.");
  return { name, description: (input.description ?? "").trim().slice(0, 1500), assumptions: (input.assumptions ?? "").trim().slice(0, 1500) };
}

export async function createPersona(s: Session, input: PersonaInput): Promise<string> {
  const c = clean(input);
  const [{ n } = { n: 0 }] = await s.driver.select<{ n: number }>("SELECT COUNT(*) AS n FROM personas WHERE deleted_at IS NULL");
  if (n >= MAX_PERSONAS) throw new ValidationError(`Use até ${MAX_PERSONAS} personas.`);
  const now = s.now();
  const id = uuidv7(now);
  await s.driver.batch([
    {
      sql: "INSERT INTO personas (id, name, description, assumptions, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
      params: [id, c.name, c.description, c.assumptions, now, now, s.deviceId],
    },
  ]);
  return id;
}

export async function updatePersona(s: Session, id: string, input: PersonaInput): Promise<void> {
  const c = clean(input);
  const now = s.now();
  const res = await s.driver.batch([
    {
      sql: `UPDATE personas SET name = ?, description = ?, assumptions = ?, updated_at = ?, version = version + 1, device_id = ?
            WHERE id = ? AND deleted_at IS NULL`,
      params: [c.name, c.description, c.assumptions, now, s.deviceId, id],
    },
  ]);
  if (res.rowsAffected === 0) throw new ValidationError("Esta persona não existe mais.");
}

export async function setPersonaDeleted(s: Session, id: string, deleted: boolean): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE personas SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
      params: [deleted ? now : null, now, s.deviceId, id],
    },
  ]);
}

/** A first draft from the profile, for the creator to edit. Never saved on its own. */
export function personaDraftFromProfile(p: CreatorProfile): PersonaInput {
  const niche = p.mainNiche.trim() || "o seu assunto";
  return {
    name: "Quem está começando",
    description: p.audience.trim()
      ? `${p.audience.trim()}. Conhece pouco de ${niche.toLowerCase()} e quer resultado sem complicação.`
      : `Pessoa que conhece pouco de ${niche.toLowerCase()} e quer resultado sem complicação.`,
    assumptions: "Escrita a partir do seu perfil. É uma suposição sua sobre o público, não um dado verificado.",
  };
}
