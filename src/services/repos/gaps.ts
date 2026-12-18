import { uuidv7 } from "@/lib/ids";
import type { Session } from "../session";
import { containsTerm, keywords } from "../preflight/text";
import { listBoard, PLATFORM_LABEL, type ContentItem, type Platform } from "./content";
import { listIdeas, type Idea } from "./ideas";
import { CREATOR_FORMATS, getProfile, type CreatorFormat, type CreatorProfile } from "./profile";
import { listSeriesPlans, type SeriesSummary } from "./series";

/**
 * Content Gap Finder (docs/adr/0009). Compares the creator's own catalog
 * (cards, ideas, series) with what their profile says they do. A gap is an
 * absence in the catalog, never proof that an audience wants something: the
 * screen says so, every gap lists the data it rests on, and nothing is
 * created without the creator asking.
 */

export const GAP_DISCLAIMER =
  "Uma lacuna é algo que falta no seu catálogo, comparado com o seu perfil. Ausência não prova que o público quer esse tema: use como ponto de partida, não como previsão.";

/** Below this many cards and ideas there is too little to compare. */
export const MIN_CATALOG = 5;
/** A dismissed gap stays hidden this long, then may return if still true. */
export const GAP_DISMISS_DAYS = 90;

const DAY_MS = 86_400_000;

export type GapKind = "platform_unused" | "format_unused" | "niche_unexplored" | "ideas_piling" | "series_stalled" | "ideas_idle";

export interface GapRef {
  type: "content" | "idea" | "series";
  id: string;
  title: string;
}

export interface Gap {
  kind: GapKind;
  /** Stable key of what the gap is about, for feedback. */
  subject: string;
  title: string;
  evidence: string;
  items: GapRef[];
  action:
    | { type: "idea"; label: string; title: string; description: string; category?: string }
    | { type: "series"; label: string; seriesId: string }
    | { type: "ideas"; label: string };
}

/** Profile formats as they appear on cards. Podcasts have no card format to look for. */
export const FORMAT_ON_CARDS: Record<CreatorFormat, { platform: Platform; format: string }[]> = {
  long_video: [{ platform: "youtube", format: "video" }],
  short_video: [
    { platform: "youtube", format: "short" },
    { platform: "tiktok", format: "video" },
    { platform: "instagram", format: "reel" },
  ],
  live: [{ platform: "youtube", format: "live" }],
  carousel: [
    { platform: "tiktok", format: "carousel" },
    { platform: "instagram", format: "carousel" },
  ],
  stories: [{ platform: "instagram", format: "story" }],
  podcast: [],
};

export const GAP_LIMITS = [
  "Compara apenas o que está no IMUNIXX: conteúdos publicados fora dele não entram.",
  "Os nichos são procurados pelo termo do perfil (e pelo plural simples) em títulos, descrições, roteiros, categorias e tags; sinônimos não contam.",
  "Podcast não tem formato próprio nos cartões, então não é conferido.",
];

export interface GapInput {
  profile: Pick<CreatorProfile, "platforms" | "formats" | "secondaryNiches">;
  contents: Pick<ContentItem, "id" | "title" | "description" | "script" | "platforms" | "stage">[];
  ideas: Pick<Idea, "id" | "title" | "description" | "category" | "tags" | "status" | "updatedAt">[];
  series: Pick<SeriesSummary, "id" | "name" | "status" | "episodes" | "inProgress" | "pendingIdeas" | "lastPublishedAt" | "cadenceDays">[];
  now: number;
}

const count = (n: number, one: string, many: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;
/** The term, or its simple plural/singular, as a whole word. */
function mentionsWord(text: string, word: string): boolean {
  if (containsTerm(text, word)) return true;
  if (/s$/i.test(word) && word.length > 4 && containsTerm(text, word.slice(0, -1))) return true;
  return containsTerm(text, `${word}s`) || containsTerm(text, `${word}es`);
}

export function mentions(text: string, term: string): boolean {
  if (mentionsWord(text, term)) return true;
  const kw = keywords(term);
  return kw.length > 1 && kw.every((k) => mentionsWord(text, k));
}

export function findGaps(i: GapInput): Gap[] {
  const out: Gap[] = [];
  const catalog = i.contents.length + i.ideas.length;
  if (catalog < MIN_CATALOG) return out;

  // ── Platforms and formats the profile lists but no card uses ──
  const withPlatform = i.contents.filter((c) => c.platforms.length > 0);
  if (withPlatform.length >= 3) {
    const perPlatform = new Map<Platform, number>();
    for (const c of withPlatform) for (const p of new Set(c.platforms.map((x) => x.platform))) perPlatform.set(p, (perPlatform.get(p) ?? 0) + 1);
    const others = [...perPlatform.entries()].map(([p, n]) => `${PLATFORM_LABEL[p]}: ${n}`).join(", ");
    for (const p of i.profile.platforms) {
      if (perPlatform.get(p)) continue;
      out.push({
        kind: "platform_unused",
        subject: p,
        title: `Nenhum conteúdo para ${PLATFORM_LABEL[p]}`,
        evidence: `Seu perfil inclui ${PLATFORM_LABEL[p]}, mas nenhum dos ${count(withPlatform.length, "conteúdo", "conteúdos")} com plataforma marcada é para ela (${others}).`,
        items: [],
        action: {
          type: "idea",
          label: "Criar ideia",
          title: "",
          description: `Ideia para ${PLATFORM_LABEL[p]}, que ainda não tem conteúdos no seu catálogo.`,
        },
      });
    }
    for (const f of i.profile.formats) {
      const targets = FORMAT_ON_CARDS[f];
      if (!targets.length) continue;
      const used = withPlatform.some((c) => c.platforms.some((p) => targets.some((t) => t.platform === p.platform && t.format === p.format)));
      if (used) continue;
      const label = CREATOR_FORMATS.find((x) => x.id === f)!.label;
      out.push({
        kind: "format_unused",
        subject: f,
        title: `Nenhum conteúdo em ${label.toLowerCase()}`,
        evidence: `Seu perfil diz que você faz ${label.toLowerCase()}, mas nenhum dos ${count(withPlatform.length, "conteúdo", "conteúdos")} com plataforma marcada usa esse formato.`,
        items: [],
        action: { type: "idea", label: "Criar ideia", title: "", description: `Ideia em ${label.toLowerCase()}.` },
      });
    }
  }

  // ── Secondary niches never mentioned ──
  const texts = [
    ...i.contents.map((c) => `${c.title}\n${c.description}\n${c.script}`),
    ...i.ideas.map((d) => `${d.title}\n${d.description}\n${d.category}\n${d.tags.join(" ")}`),
  ];
  for (const niche of i.profile.secondaryNiches) {
    if (texts.some((t) => mentions(t, niche))) continue;
    out.push({
      kind: "niche_unexplored",
      subject: niche.toLocaleLowerCase(),
      title: `“${niche}” ainda não aparece no seu catálogo`,
      evidence: `É um nicho secundário do seu perfil, mas não aparece em nenhum dos ${count(i.contents.length, "conteúdo", "conteúdos")} nem das ${count(i.ideas.length, "ideia", "ideias")}.`,
      items: [],
      action: { type: "idea", label: "Criar ideia", title: "", description: `Ideia sobre ${niche}.`, category: niche },
    });
  }

  // ── Categories and tags with ideas piling up, none turned into content ──
  const open = (d: GapInput["ideas"][number]) => d.status === "new" || d.status === "reviewing" || d.status === "approved";
  const groups = new Map<string, { label: string; via: "category" | "tag"; ideas: GapInput["ideas"] }>();
  for (const d of i.ideas) {
    const keys: [string, string, "category" | "tag"][] = [];
    if (d.category.trim()) keys.push([d.category.trim().toLocaleLowerCase(), d.category.trim(), "category"]);
    for (const t of d.tags) keys.push([t.toLocaleLowerCase(), t, "tag"]);
    for (const [key, label, via] of keys) {
      const g = groups.get(key) ?? { label, via, ideas: [] };
      if (!g.ideas.includes(d)) g.ideas.push(d);
      groups.set(key, g);
    }
  }
  for (const [key, g] of groups) {
    const waiting = g.ideas.filter(open);
    const converted = g.ideas.filter((d) => d.status === "converted");
    if (waiting.length < 3 || converted.length > 0) continue;
    out.push({
      kind: "ideas_piling",
      subject: key,
      title: `${count(waiting.length, "ideia", "ideias")} em “${g.label}” e nenhuma virou conteúdo`,
      evidence: `${count(waiting.length, "ideia", "ideias")} ${g.via === "category" ? "da categoria" : "com a tag"} “${g.label}” ${waiting.length === 1 ? "espera" : "esperam"} no IdeaVault, e nenhuma ${g.via === "category" ? "dessa categoria" : "com essa tag"} foi transformada em conteúdo.`,
      items: waiting.map((d) => ({ type: "idea", id: d.id, title: d.title })),
      action: { type: "ideas", label: "Abrir IdeaVault" },
    });
  }

  // ── Active series with nothing in preparation for a while ──
  for (const se of i.series) {
    if (se.status !== "active" || se.episodes === 0 || se.inProgress > 0) continue;
    const limit = Math.max(30, (se.cadenceDays ?? 0) * 2);
    const since = se.lastPublishedAt ? Math.floor((i.now - se.lastPublishedAt) / DAY_MS) : null;
    if (since !== null && since < limit) continue;
    out.push({
      kind: "series_stalled",
      subject: se.id,
      title: `A série “${se.name}” está parada`,
      evidence:
        (since !== null
          ? `O último episódio foi publicado há ${count(since, "dia", "dias")} e nenhum está em preparação.`
          : "Nenhum episódio foi publicado e nenhum está em preparação.") +
        (se.pendingIdeas ? ` Há ${count(se.pendingIdeas, "ideia guardada", "ideias guardadas")} para ela.` : ""),
      items: [{ type: "series", id: se.id, title: se.name }],
      action: { type: "series", label: "Abrir a série", seriesId: se.id },
    });
  }

  // ── Approved ideas waiting a long time ──
  const idle = i.ideas.filter((d) => d.status === "approved" && i.now - d.updatedAt >= 30 * DAY_MS);
  if (idle.length >= 3) {
    idle.sort((a, b) => a.updatedAt - b.updatedAt);
    out.push({
      kind: "ideas_idle",
      subject: "approved",
      title: `${count(idle.length, "ideia aprovada", "ideias aprovadas")} há mais de 30 dias`,
      evidence: `Foram aprovadas e continuam sem conteúdo. A mais antiga não muda há ${count(Math.floor((i.now - idle[0]!.updatedAt) / DAY_MS), "dia", "dias")}.`,
      items: idle.map((d) => ({ type: "idea", id: d.id, title: d.title })),
      action: { type: "ideas", label: "Abrir IdeaVault" },
    });
  }
  return out;
}

export interface GapReport {
  gaps: Gap[];
  /** Cards and ideas the comparison read. */
  catalog: number;
  /** Profile has nothing to compare against. */
  profileEmpty: boolean;
  hidden: number;
}

const feedbackKind = (k: GapKind) => `gap.${k}`;

export async function listGaps(s: Session): Promise<GapReport> {
  const now = s.now();
  const profile = await getProfile(s);
  const contents = await listBoard(s);
  const ideas = await listIdeas(s, { view: "all" });
  const series = await listSeriesPlans(s);
  const all = findGaps({ profile, contents, ideas, series, now });
  const feedback = await s.driver.select<{ kind: string; subject: string; verdict: string; created_at: number }>(
    `SELECT kind, subject, verdict, created_at FROM recommendation_feedback
     WHERE deleted_at IS NULL AND kind LIKE 'gap.%' ORDER BY created_at`,
  );
  const last = new Map(feedback.map((f) => [`${f.kind}/${f.subject}`, f]));
  const gaps = all.filter((g) => {
    const f = last.get(`${feedbackKind(g.kind)}/${g.subject}`);
    return !(f?.verdict === "dismissed" && now - f.created_at < GAP_DISMISS_DAYS * DAY_MS);
  });
  return {
    gaps,
    catalog: contents.length + ideas.length,
    profileEmpty: !profile.platforms.length && !profile.formats.length && !profile.secondaryNiches.length,
    hidden: all.length - gaps.length,
  };
}

/** Hides a gap for GAP_DISMISS_DAYS. Returns the feedback id, for undo. */
export async function dismissGap(s: Session, gap: Gap): Promise<string> {
  const now = s.now();
  const id = uuidv7(now);
  await s.driver.batch([
    {
      sql: `INSERT INTO recommendation_feedback (id, kind, subject, verdict, evidence, created_at, updated_at, device_id)
            VALUES (?, ?, ?, 'dismissed', ?, ?, ?, ?)`,
      params: [id, feedbackKind(gap.kind), gap.subject, `${gap.title}. ${gap.evidence}`, now, now, s.deviceId],
    },
  ]);
  return id;
}

/** Shows every dismissed gap again (soft-deletes the feedback). */
export async function showDismissedGaps(s: Session): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: `UPDATE recommendation_feedback SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ?
            WHERE kind LIKE 'gap.%' AND verdict = 'dismissed' AND deleted_at IS NULL`,
      params: [now, now, s.deviceId],
    },
  ]);
}
