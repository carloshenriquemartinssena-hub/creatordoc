/**
 * Real videos that show a format well. Link, creator, platform and
 * publication date of each entry come from the platform's own data (the
 * YouTube entries were looked up through the YouTube data that vidIQ serves,
 * on the day in `checkedAt`). Nothing here is made up, and the app shows only
 * what was published in the last six months, so an old video is never
 * presented as recent (ADR 0011). Titles drop only the trailing hashtags.
 */
import type { Format } from "./content";

export type RefPlatform = "YouTube" | "TikTok" | "Instagram";

export interface Reference {
  format: Format["id"];
  title: string;
  creator: string;
  platform: RefPlatform;
  url: string;
  /** Publication date, YYYY-MM-DD, as the platform shows it. */
  publishedAt: string;
  /** When the link and the date were checked, YYYY-MM-DD. */
  checkedAt: string;
}

export const REFERENCES: Reference[] = [
  { format: "antes-depois", title: "Transformação de cozinha completa: do caos à cozinha que ela sempre quis", creator: "Tati Decora", platform: "YouTube", url: "https://www.youtube.com/watch?v=3HYHM9y3Fdc", publishedAt: "2026-08-07", checkedAt: "2026-12-18" },
  { format: "antes-depois", title: "Nós acreditamos e fizemos uma transformação e tanto", creator: "Casa nova - idéias e reformas", platform: "YouTube", url: "https://www.youtube.com/watch?v=YC32hCDzt8w", publishedAt: "2026-07-03", checkedAt: "2026-12-18" },
  { format: "tutoriais", title: "Maquiagem de monstro para o Halloween - boca gigante", creator: "Ana Gabriela", platform: "YouTube", url: "https://www.youtube.com/watch?v=LseCNzDUY24", publishedAt: "2026-10-24", checkedAt: "2026-12-18" },
  { format: "tutoriais", title: "4 tranças fáceis para iniciantes! Passo a passo", creator: "Daiane Rocha Hair", platform: "YouTube", url: "https://www.youtube.com/watch?v=P3T8Imlo_Ys", publishedAt: "2026-09-16", checkedAt: "2026-12-18" },
  { format: "tutoriais", title: "Transformei arroz que sobrou em Doritos", creator: "Patricio Carvalho", platform: "YouTube", url: "https://www.youtube.com/watch?v=9FzNKn4Y658", publishedAt: "2026-08-30", checkedAt: "2026-12-18" },
  { format: "comparacoes", title: "Xbox Series S vs PS5...", creator: "Dymbz", platform: "YouTube", url: "https://www.youtube.com/watch?v=fImbQIrsxCU", publishedAt: "2026-10-12", checkedAt: "2026-12-18" },
  { format: "comparacoes", title: "Part 2 alcohol markers vs acrylic markers? Who win?", creator: "TANYA DRAWING", platform: "YouTube", url: "https://www.youtube.com/watch?v=7e13niEzWOE", publishedAt: "2026-09-01", checkedAt: "2026-12-18" },
  { format: "comparacoes", title: "Does Italy actually have the best pizza?!", creator: "Parker Seidel", platform: "YouTube", url: "https://www.youtube.com/watch?v=kSrozdVWC2w", publishedAt: "2026-07-20", checkedAt: "2026-12-18" },
  { format: "desafios", title: "Surviving sticky vs slippery for 24 hours!", creator: "Stay Wild", platform: "YouTube", url: "https://www.youtube.com/watch?v=UntjN5uP6cY", publishedAt: "2026-11-22", checkedAt: "2026-12-18" },
  { format: "desafios", title: "Eat everything in a grocery store, win $1,000,000", creator: "MrBeast", platform: "YouTube", url: "https://www.youtube.com/watch?v=plN7JMbadRg", publishedAt: "2026-10-03", checkedAt: "2026-12-18" },
  { format: "desafios", title: "Sobrevivemos em uma piscina vazia por 24 horas", creator: "Emilly Vick", platform: "YouTube", url: "https://www.youtube.com/watch?v=-yPW3z_v_tw", publishedAt: "2026-07-05", checkedAt: "2026-12-18" },
  { format: "reacoes", title: "Italians react to pizza challenge compilation", creator: "Lionfield", platform: "YouTube", url: "https://www.youtube.com/watch?v=iE08zdMJJCw", publishedAt: "2026-11-04", checkedAt: "2026-12-18" },
  { format: "reacoes", title: "Que raça é essa mesmo?", creator: "GARNIZE", platform: "YouTube", url: "https://www.youtube.com/watch?v=UWpefg1WtuU", publishedAt: "2026-07-31", checkedAt: "2026-12-18" },
  { format: "microdocumentario", title: "Fernando González y Mateo: una historia de superación (microdocumental)", creator: "Hogar de Cristo", platform: "YouTube", url: "https://www.youtube.com/watch?v=XWLPzFPeqBk", publishedAt: "2026-11-29", checkedAt: "2026-12-18" },
];

export const RECENT_MONTHS = 6;

/** Day the reference stops being recent: six months after publication. */
export function recentUntil(publishedAt: string): number {
  const [y, m, d] = publishedAt.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1 + RECENT_MONTHS, d, 23, 59, 59);
}

/** References of a format published in the last six months, newest first. */
export function recentReferences(format: string, now: number, list: Reference[] = REFERENCES): Reference[] {
  return list
    .filter((r) => r.format === format && Date.parse(`${r.publishedAt}T00:00:00Z`) <= now && now <= recentUntil(r.publishedAt))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}
