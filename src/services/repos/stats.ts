import type { Session } from "../session";

export interface LibraryTotals {
  ideas: number;
  contentProduced: number;
  contentPublished: number;
}

/** Totals computed from stored rows — never estimated. */
export async function libraryTotals(s: Session): Promise<LibraryTotals> {
  const [ideas] = await s.driver.select<{ n: number }>("SELECT COUNT(*) AS n FROM ideas WHERE deleted_at IS NULL");
  const [content] = await s.driver.select<{ produced: number | null; published: number | null }>(
    `SELECT SUM(CASE WHEN stage IN ('ready', 'published') OR status IN ('scheduled', 'published') THEN 1 ELSE 0 END) AS produced,
            SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published
     FROM content_items WHERE deleted_at IS NULL`,
  );
  return {
    ideas: ideas?.n ?? 0,
    contentProduced: content?.produced ?? 0,
    contentPublished: content?.published ?? 0,
  };
}
