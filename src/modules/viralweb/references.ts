/**
 * Real videos that show a format well. Each entry was opened and checked by
 * a person: link, creator, platform and publication date. Nothing here is
 * made up, and the app shows only what was published in the last six months,
 * so an old video is never presented as recent (ADR 0011).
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

export const REFERENCES: Reference[] = [];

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
