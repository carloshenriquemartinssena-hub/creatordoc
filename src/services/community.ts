/**
 * Comunidade e vitrine do mês (0.12–0.13, ADR 0019/0020). No server of our
 * own: the product owner edits a JSON file (feed/imunixx.json in the public
 * releases repository) from the admin page of the site, and every app reads it
 * on start and every few hours. Highlights only with each creator's consent
 * (they applied themselves).
 */
import { isDesktop, native } from "./native";
import { PLATFORMS, type Platform } from "./repos/content";
import type { MonthRecap } from "./repos/recap";
import { STORE_CATEGORIES, STORE_ITEMS, type StoreItem } from "./store";

export const FEED_URL = "https://raw.githubusercontent.com/carloshenriquemartinssena-hub/creatordoc-releases/main/feed/imunixx.json";

export interface HighlightedCreator {
  name: string;
  /** A small JPEG data URL, or "" for initials. */
  photo: string;
  handles: Partial<Record<Platform, string>>;
  niche: string;
  /** Why they were chosen, in one sentence. */
  reason: string;
}

export interface HighlightEdition {
  /** "2027-01" */
  month: string;
  creators: HighlightedCreator[];
}

export interface Feed {
  community: HighlightEdition | null;
  /** Store items the owner put in the monthly draw; empty: all of them. */
  storePool: string[];
  /** When the owner published it (epoch ms), 0 if unknown. */
  updatedAt: number;
}

export const EMPTY_FEED: Feed = { community: null, storePool: [], updatedAt: 0 };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Reads the published file defensively: anything odd is dropped, never shown. */
export function parseFeed(text: string): Feed {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return EMPTY_FEED;
  }
  if (!raw || typeof raw !== "object") return EMPTY_FEED;
  const r = raw as Record<string, unknown>;
  let community: HighlightEdition | null = null;
  const c = r.community as Record<string, unknown> | undefined;
  if (c && typeof c === "object" && /^\d{4}-\d{2}$/.test(String(c.month)) && Array.isArray(c.creators)) {
    const creators = c.creators
      .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
      .map((x) => {
        const handles: Partial<Record<Platform, string>> = {};
        const h = (x.handles ?? {}) as Record<string, unknown>;
        for (const p of PLATFORMS) {
          const v = str(h[p], 40).replace(/^@+/, "");
          if (v && /^[\p{L}\p{N}._-]+$/u.test(v)) handles[p] = v;
        }
        const photo = str(x.photo, 400_000);
        return {
          name: str(x.name, 60),
          photo: /^data:image\/(jpeg|png|webp);base64,/.test(photo) ? photo : "",
          handles,
          niche: str(x.niche, 80),
          reason: str(x.reason, 240),
        };
      })
      .filter((x) => x.name)
      .slice(0, 10);
    if (creators.length) community = { month: String(c.month), creators };
  }
  const ids = new Set(STORE_ITEMS.map((i) => i.id));
  const pool = Array.isArray((r.store as Record<string, unknown> | undefined)?.pool)
    ? ((r.store as Record<string, unknown>).pool as unknown[]).filter((x): x is string => typeof x === "string" && ids.has(x))
    : [];
  const updatedAt = typeof r.updatedAt === "number" ? r.updatedAt : 0;
  return { community, storePool: [...new Set(pool)], updatedAt };
}

/** Downloads the feed (Rust on the app, fetch in the browser preview). */
export async function fetchFeed(): Promise<Feed> {
  const text = isDesktop ? await native.call<string>("community_feed") : await (await fetch(FEED_URL, { cache: "no-store" })).text();
  return parseFeed(text);
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const s = new Date(y!, m! - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const PROFILE_URL: Record<Platform, (h: string) => string> = {
  youtube: (h) => `https://www.youtube.com/@${h}`,
  tiktok: (h) => `https://www.tiktok.com/@${h}`,
  instagram: (h) => `https://www.instagram.com/${h}`,
};

// ─── Vitrine do mês ────────────────────────────────────────────────────────

export const MONTHLY_COUNT = 5;

/** Small deterministic generator (mulberry32) seeded by the month text. */
function rng(seedText: string) {
  let h = 1779033703 ^ seedText.length;
  for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 3432918353), (h = (h << 13) | (h >>> 19));
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The 5 items on sale this month: drawn from the owner's pool (or every item),
 * the same for everyone in the same month, from as many categories as possible.
 * The admin page uses the same algorithm (keep them identical).
 */
export function monthlyItems(month: string, pool: readonly string[] = []): StoreItem[] {
  const ids = new Set(pool);
  const base = pool.length ? STORE_ITEMS.filter((i) => ids.has(i.id)) : [...STORE_ITEMS];
  const next = rng(`imunixx-${month}`);
  const shuffled = [...base].sort((a, b) => a.id.localeCompare(b.id));
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  const out: StoreItem[] = [];
  const used = new Set<string>();
  for (const pass of [0, 1]) {
    for (const item of shuffled) {
      if (out.length === MONTHLY_COUNT) break;
      if (out.includes(item)) continue;
      if (pass === 0 && used.has(item.category) && used.size < STORE_CATEGORIES.length) continue;
      out.push(item);
      used.add(item.category);
    }
  }
  return out;
}

// ─── Candidatura ──────────────────────────────────────────────────────────

/** Points of a month, shown to the creator with how they are counted. */
export const SCORE_RULES = [
  { key: "published", label: "cada publicação", points: 10 },
  { key: "activeDays", label: "cada dia criando", points: 4 },
  { key: "bestStreak", label: "cada dia da maior sequência", points: 3 },
  { key: "hours", label: "cada hora de trabalho registrada", points: 2 },
  { key: "preflightRuns", label: "cada revisão no Preflight", points: 2 },
  { key: "ideas", label: "cada ideia nova", points: 1 },
] as const;

export function monthScore(r: MonthRecap): number {
  const v = { published: r.published, activeDays: r.activeDays.length, bestStreak: r.bestStreak, hours: Math.floor(r.minutes / 60), preflightRuns: r.preflightRuns, ideas: Math.min(r.ideas, 100) };
  return SCORE_RULES.reduce((n, rule) => n + v[rule.key] * rule.points, 0);
}

/** The month a creator can apply for today: the past one, from the 1st to the 10th. */
export function applicationMonth(today: string): string | null {
  const day = Number(today.slice(8, 10));
  if (day > 10) return null;
  const [y, m] = today.slice(0, 7).split("-").map(Number);
  return m === 1 ? `${y! - 1}-12` : `${y}-${String(m! - 1).padStart(2, "0")}`;
}

export interface Application {
  v: 1;
  month: string;
  name: string;
  handles: Partial<Record<Platform, string>>;
  niche: string;
  score: number;
  published: number;
  activeDays: number;
  bestStreak: number;
  hours: number;
  preflightRuns: number;
  ideas: number;
  device: string;
}

export function buildApplication(r: MonthRecap, p: { displayName: string; handles: Partial<Record<Platform, string>>; mainNiche: string }, device: string): Application {
  return {
    v: 1,
    month: r.month,
    name: p.displayName,
    handles: p.handles,
    niche: p.mainNiche,
    score: monthScore(r),
    published: r.published,
    activeDays: r.activeDays.length,
    bestStreak: r.bestStreak,
    hours: Math.round((r.minutes / 60) * 10) / 10,
    preflightRuns: r.preflightRuns,
    ideas: r.ideas,
    device: device.slice(0, 8),
  };
}

/** The Discord message: a readable card plus the data in a code block the admin page reads. */
export function discordMessage(a: Application, withPhoto: boolean): string {
  const handles = PLATFORMS.filter((p) => a.handles[p]).map((p) => `${p}: @${a.handles[p]}`).join(" · ");
  const embed: Record<string, unknown> = {
    title: `Candidatura · ${monthLabel(a.month)}`,
    description: `**${a.name}**${a.niche ? ` · ${a.niche}` : ""}\n${handles || "sem @ informado"}`,
    color: 0xf5b83d,
    fields: [
      { name: "Pontos", value: String(a.score), inline: true },
      { name: "Publicações", value: String(a.published), inline: true },
      { name: "Dias criando", value: String(a.activeDays), inline: true },
      { name: "Maior sequência", value: `${a.bestStreak} dias`, inline: true },
      { name: "Horas", value: String(a.hours).replace(".", ","), inline: true },
      { name: "Preflight", value: String(a.preflightRuns), inline: true },
    ],
    footer: { text: "Enviado pelo app IMUNIXX" },
  };
  if (withPhoto) embed.thumbnail = { url: "attachment://avatar.jpg" };
  return JSON.stringify({
    username: "IMUNIXX · Candidaturas",
    content: "```imunixx\n" + JSON.stringify(a) + "\n```",
    embeds: [embed],
    allowed_mentions: { parse: [] },
  });
}

export const applyAvailable = (): Promise<boolean> => (isDesktop ? native.call<boolean>("community_apply_available") : Promise.resolve(false));

export async function sendApplication(a: Application, avatarDataUrl: string): Promise<void> {
  const b64 = avatarDataUrl.startsWith("data:image/jpeg;base64,") ? avatarDataUrl.slice(23) : null;
  await native.call<void>("community_apply", { payload: discordMessage(a, !!b64), avatar: b64 });
}
