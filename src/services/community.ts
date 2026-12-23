import type { Platform } from "./repos/content";

/**
 * Comunidade (0.12, em breve). There is no server: each monthly version of the
 * app brings the creators highlighted for the previous month, written here by
 * the IMUNIXX team, only with the written consent of each creator (name, photo
 * and @ they chose to share). Empty until the first edition: the screen then
 * says so instead of showing invented people.
 */
export interface HighlightedCreator {
  name: string;
  /** Path of the photo shipped with the app (public/community/...). */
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

export const HIGHLIGHT_EDITIONS: HighlightEdition[] = [];

export function currentEdition(editions: readonly HighlightEdition[] = HIGHLIGHT_EDITIONS): HighlightEdition | null {
  return [...editions].sort((a, b) => b.month.localeCompare(a.month))[0] ?? null;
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
