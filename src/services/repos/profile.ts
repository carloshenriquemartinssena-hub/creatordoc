import { ValidationError, type Session } from "../session";
import { PLATFORMS, type Platform } from "./content";

/**
 * The shared Creator Profile (docs/SPEC-EXPANSION.md §8): the one place every
 * intelligence module reads the creator's niche, audience and preferences from,
 * so no module keeps its own copy. A single row with a fixed id (ADR 0004).
 */
export const PROFILE_ID = "creator-profile";

export const CREATOR_FORMATS = [
  { id: "long_video", label: "Vídeo longo" },
  { id: "short_video", label: "Vídeo curto vertical" },
  { id: "live", label: "Live" },
  { id: "carousel", label: "Carrossel" },
  { id: "stories", label: "Stories" },
  { id: "podcast", label: "Podcast" },
] as const;
export type CreatorFormat = (typeof CREATOR_FORMATS)[number]["id"];

export const CONTENT_OBJECTIVES = [
  { id: "grow", label: "Crescer a audiência" },
  { id: "engage", label: "Engajar quem já acompanha" },
  { id: "educate", label: "Ensinar" },
  { id: "entertain", label: "Entreter" },
  { id: "monetize", label: "Monetizar o canal" },
  { id: "sell", label: "Vender produtos ou serviços" },
  { id: "brand", label: "Construir marca pessoal" },
] as const;
export type ContentObjective = (typeof CONTENT_OBJECTIVES)[number]["id"];

export const LANGUAGES = [
  { id: "pt-BR", label: "Português (Brasil)" },
  { id: "pt-PT", label: "Português (Portugal)" },
  { id: "en", label: "Inglês" },
  { id: "es", label: "Espanhol" },
] as const;
export type Language = (typeof LANGUAGES)[number]["id"];

/** ISO 3166 codes the interface offers; "global" means no specific region. */
export const REGIONS = [
  { id: "BR", label: "Brasil" },
  { id: "PT", label: "Portugal" },
  { id: "AO", label: "Angola" },
  { id: "MZ", label: "Moçambique" },
  { id: "US", label: "Estados Unidos" },
  { id: "MX", label: "México" },
  { id: "AR", label: "Argentina" },
  { id: "ES", label: "Espanha" },
  { id: "global", label: "Sem região específica" },
] as const;
export type Region = (typeof REGIONS)[number]["id"];

export const MAX_SECONDARY_NICHES = 2;
const MAX_TOPICS = 20;
const SHORT = 80;
const LONG = 500;

export interface CreatorProfile {
  mainNiche: string;
  secondaryNiches: string[];
  audience: string;
  language: Language;
  region: Region;
  platforms: Platform[];
  formats: CreatorFormat[];
  objectives: ContentObjective[];
  postsPerWeek: number | null;
  avoidTopics: string[];
  communicationStyle: string;
  /** "Learn From My Content" (§8): off until the user turns it on. */
  learnFromContent: boolean;
  updatedAt: number | null;
}

export const EMPTY_PROFILE: CreatorProfile = {
  mainNiche: "",
  secondaryNiches: [],
  audience: "",
  language: "pt-BR",
  region: "BR",
  platforms: [],
  formats: [],
  objectives: [],
  postsPerWeek: null,
  avoidTopics: [],
  communicationStyle: "",
  learnFromContent: false,
  updatedAt: null,
};

interface ProfileRow {
  main_niche: string;
  secondary_niches: string;
  audience: string;
  language: string;
  region: string;
  platforms: string;
  formats: string;
  objectives: string;
  posts_per_week: number | null;
  avoid_topics: string;
  communication_style: string;
  learn_from_content: number;
  updated_at: number;
}

/** Parse a stored JSON list, keeping only allowed values (a damaged cell reads as empty). */
function list<T extends string>(json: string, allowed?: readonly T[]): T[] {
  try {
    const value: unknown = JSON.parse(json);
    if (!Array.isArray(value)) return [];
    const strings = value.filter((v): v is T => typeof v === "string");
    return allowed ? strings.filter((v) => allowed.includes(v)) : strings;
  } catch {
    return [];
  }
}

const ids = <T extends { id: string }>(items: readonly T[]) => items.map((i) => i.id as T["id"]);

function oneOf<T extends string>(value: string, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/** The saved profile, or the empty one (with `updatedAt: null`) before the first save. */
export async function getProfile(s: Session): Promise<CreatorProfile> {
  const rows = await s.driver.select<ProfileRow>(
    "SELECT * FROM creator_profiles WHERE id = ? AND deleted_at IS NULL",
    [PROFILE_ID],
  );
  const r = rows[0];
  if (!r) return EMPTY_PROFILE;
  return {
    mainNiche: r.main_niche,
    secondaryNiches: list(r.secondary_niches),
    audience: r.audience,
    language: oneOf(r.language, ids(LANGUAGES), "pt-BR"),
    region: oneOf(r.region, ids(REGIONS), "global"),
    platforms: list(r.platforms, PLATFORMS),
    formats: list(r.formats, ids(CREATOR_FORMATS)),
    objectives: list(r.objectives, ids(CONTENT_OBJECTIVES)),
    postsPerWeek: r.posts_per_week,
    avoidTopics: list(r.avoid_topics),
    communicationStyle: r.communication_style,
    learnFromContent: r.learn_from_content === 1,
    updatedAt: r.updated_at,
  };
}

/** True when the creator has told CreatorDoc enough for recommendations to use. */
export function profileIsFilled(p: CreatorProfile): boolean {
  return p.mainNiche.trim() !== "" && p.platforms.length > 0;
}

const clean = (text: string, max: number) => text.replace(/\s+/g, " ").trim().slice(0, max);

/** Trimmed, deduplicated (ignoring case and accents), bounded list of short texts. */
export function cleanTopics(values: readonly string[], max = MAX_TOPICS): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const text = clean(raw, SHORT);
    const key = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length === max) break;
  }
  return out;
}

function onlyAllowed<T extends string>(values: readonly string[], allowed: readonly T[], what: string): T[] {
  const unknown = values.filter((v) => !(allowed as readonly string[]).includes(v));
  if (unknown.length) throw new ValidationError(`${what} inválido: ${unknown.join(", ")}.`);
  return [...new Set(values)] as T[];
}

export type ProfilePatch = Partial<Omit<CreatorProfile, "updatedAt">>;

/** Validates a patch against the current profile and returns the complete next profile. */
export function applyProfilePatch(current: CreatorProfile, patch: ProfilePatch): CreatorProfile {
  const next = { ...current };
  if (patch.mainNiche !== undefined) next.mainNiche = clean(patch.mainNiche, SHORT);
  if (patch.secondaryNiches !== undefined) {
    const niches = cleanTopics(patch.secondaryNiches, Number.POSITIVE_INFINITY);
    if (niches.length > MAX_SECONDARY_NICHES) {
      throw new ValidationError(`Escolha no máximo ${MAX_SECONDARY_NICHES} nichos secundários.`);
    }
    next.secondaryNiches = niches;
  }
  if (patch.audience !== undefined) next.audience = clean(patch.audience, LONG);
  if (patch.language !== undefined) next.language = onlyAllowed([patch.language], ids(LANGUAGES), "Idioma")[0]!;
  if (patch.region !== undefined) next.region = onlyAllowed([patch.region], ids(REGIONS), "Região")[0]!;
  if (patch.platforms !== undefined) next.platforms = onlyAllowed(patch.platforms, PLATFORMS, "Plataforma");
  if (patch.formats !== undefined) next.formats = onlyAllowed(patch.formats, ids(CREATOR_FORMATS), "Formato");
  if (patch.objectives !== undefined) {
    next.objectives = onlyAllowed(patch.objectives, ids(CONTENT_OBJECTIVES), "Objetivo");
  }
  if (patch.postsPerWeek !== undefined) {
    const n = patch.postsPerWeek;
    if (n !== null && (!Number.isInteger(n) || n < 0 || n > 50)) {
      throw new ValidationError("A frequência precisa ser um número inteiro entre 0 e 50 por semana.");
    }
    next.postsPerWeek = n;
  }
  if (patch.avoidTopics !== undefined) next.avoidTopics = cleanTopics(patch.avoidTopics);
  if (patch.communicationStyle !== undefined) next.communicationStyle = clean(patch.communicationStyle, LONG);
  if (patch.learnFromContent !== undefined) next.learnFromContent = patch.learnFromContent;
  return next;
}

/** Creates the profile on first save, updates it afterwards. One atomic statement. */
export async function saveProfile(s: Session, patch: ProfilePatch): Promise<CreatorProfile> {
  const current = await getProfile(s);
  const p = applyProfilePatch(current, patch);
  const now = s.now();
  const values = [
    p.mainNiche,
    JSON.stringify(p.secondaryNiches),
    p.audience,
    p.language,
    p.region,
    JSON.stringify(p.platforms),
    JSON.stringify(p.formats),
    JSON.stringify(p.objectives),
    p.postsPerWeek,
    JSON.stringify(p.avoidTopics),
    p.communicationStyle,
    p.learnFromContent ? 1 : 0,
  ];
  await s.driver.batch([
    {
      sql: `INSERT INTO creator_profiles (id, main_niche, secondary_niches, audience, language, region, platforms,
              formats, objectives, posts_per_week, avoid_topics, communication_style, learn_from_content,
              created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (id) DO UPDATE SET
              main_niche = excluded.main_niche, secondary_niches = excluded.secondary_niches,
              audience = excluded.audience, language = excluded.language, region = excluded.region,
              platforms = excluded.platforms, formats = excluded.formats, objectives = excluded.objectives,
              posts_per_week = excluded.posts_per_week, avoid_topics = excluded.avoid_topics,
              communication_style = excluded.communication_style,
              learn_from_content = excluded.learn_from_content, deleted_at = NULL,
              updated_at = excluded.updated_at, version = creator_profiles.version + 1,
              device_id = excluded.device_id`,
      params: [PROFILE_ID, ...values, now, now, s.deviceId],
    },
  ]);
  return { ...p, updatedAt: now };
}
