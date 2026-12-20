/**
 * Quick creation: a finished video, its texts, the networks and the cover in
 * one go, for someone who does not know the app yet. It writes a content
 * (stage "ready"), a Publisher publication and, if there is a cover, a library
 * entry linked to the content, all in one transaction.
 */
import { wallTimeToUtc } from "@/lib/zoned";
import type { Statement } from "../db/types";
import { ValidationError, type Session } from "../session";
import { assetInsert, linkInsert } from "./assets";
import { cleanPlatforms, contentStatements, type ContentPlatform, type Schedule } from "./content";
import { publicationStatements } from "./publisher";

export interface QuickInput {
  /** Path on the computer; on the phone or in the browser only the file name. */
  filePath: string | null;
  title: string;
  description: string;
  hashtags: string[];
  targets: ContentPlatform[];
  /** Title on YouTube when it differs from the main title. */
  youtubeTitle?: string;
  schedule: Schedule | null;
  cover: { path: string; name?: string } | null;
}

/** "#Receita Fácil" → "#ReceitaFácil"; null when nothing is left. */
export function normalizeHashtag(raw: string): string | null {
  const body = raw
    .trim()
    .replace(/^#+/, "")
    .replace(/[^\p{L}\p{N}_]/gu, "");
  return body ? `#${body.slice(0, 100)}` : null;
}

/** Hashtags from free text (spaces, commas or line breaks), without repeats. */
export function parseHashtags(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of text.split(/[\s,;]+/)) {
    const tag = normalizeHashtag(part);
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    out.push(tag);
  }
  return out;
}

/** The text that goes out: the description, then the hashtags on their own line. */
export function composeCaption(description: string, tags: string[]): string {
  const text = description.trim();
  const line = tags.join(" ");
  return [text, line].filter(Boolean).join("\n\n");
}

/** Default time for a target when the day has no time: same as the Publisher. */
const DEFAULT_MINUTES = 18 * 60;

export async function quickCreate(s: Session, input: QuickInput): Promise<{ contentId: string; publicationId: string }> {
  const targets = cleanPlatforms(input.targets);
  if (!targets.length) throw new ValidationError("Escolha pelo menos uma rede.");
  const tags = parseHashtags(input.hashtags.join(" "));
  const caption = composeCaption(input.description, tags);
  const content = await contentStatements(s, {
    title: input.title,
    description: input.description,
    stage: "ready",
    platforms: targets,
    schedule: input.schedule,
    filePath: input.filePath,
  });
  const when = input.schedule ? wallTimeToUtc(input.schedule.date, input.schedule.minutes ?? DEFAULT_MINUTES, s.tz()) : null;
  const publication = publicationStatements(s, {
    title: input.title,
    caption,
    contentItemId: content.id,
    filePath: input.filePath,
    targets: targets.map((t) => ({
      ...t,
      title: t.platform === "youtube" ? input.youtubeTitle : undefined,
      scheduledAt: when,
    })),
  });
  const statements: Statement[] = [...content.statements, ...publication.statements];
  if (input.cover) {
    const now = s.now();
    const path = input.cover.path.trim();
    const [existing] = await s.driver.select<{ id: string }>(
      "SELECT id FROM assets WHERE deleted_at IS NULL AND lower(path) = lower(?) LIMIT 1",
      [path],
    );
    let assetId = existing?.id;
    if (!assetId) {
      const added = assetInsert(s, { path, name: input.cover.name }, now, "thumbnail");
      statements.push(added.statement);
      assetId = added.id;
    }
    statements.push(linkInsert(s, content.id, assetId, now));
  }
  await s.driver.batch(statements);
  return { contentId: content.id, publicationId: publication.id };
}
