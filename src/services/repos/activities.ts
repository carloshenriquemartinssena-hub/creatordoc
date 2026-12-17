import { uuidv7 } from "@/lib/ids";
import { localDate } from "@/lib/time";
import type { Statement } from "../db/types";
import { ValidationError, type Session } from "../session";
import { SESSION_KINDS } from "./sessionKinds";

const SESSION_LABEL_SQL = SESSION_KINDS.map((k) => `WHEN '${k.id}' THEN '${k.label}'`).join(" ");

/** The four contribution kinds of the heatmap (spec §5), plus free entries. */
export const CONTRIBUTION_TYPES = [
  "idea_created",
  "content_in_production",
  "content_published",
  "content_distributed",
] as const;
export type ContributionType = (typeof CONTRIBUTION_TYPES)[number];
export type ActivityType = ContributionType | "manual";
/** What the heatmap and the feed show: activities plus recorded work sessions. */
export type FeedType = ActivityType | "work_session";

export const ACTIVITY_LABEL: Record<FeedType, string> = {
  idea_created: "Ideia criada",
  content_in_production: "Conteúdo em produção",
  content_published: "Conteúdo publicado",
  content_distributed: "Conteúdo distribuído",
  manual: "Outra atividade",
  work_session: "Sessão de trabalho",
};

export interface Activity {
  id: string;
  type: FeedType;
  occurredAt: number;
  localDate: string;
  /** "session": a work session (entityId is the session's id). */
  entityType: "idea" | "content" | "session" | null;
  entityId: string | null;
  title: string;
  note: string;
  /** False for work sessions logged without a start time. */
  timeKnown: boolean;
}

interface ActivityRow {
  id: string;
  type: FeedType;
  occurred_at: number;
  local_date: string;
  entity_type: "idea" | "content" | "session" | null;
  entity_id: string | null;
  title: string;
  note: string;
  time_known: number;
}

const map = (r: ActivityRow): Activity => ({
  id: r.id,
  type: r.type,
  occurredAt: r.occurred_at,
  localDate: r.local_date,
  entityType: r.entity_type,
  entityId: r.entity_id,
  title: r.title,
  note: r.note,
  timeKnown: r.time_known === 1,
});

export interface ActivityInput {
  type: ActivityType;
  title: string;
  note?: string;
  entityType?: "idea" | "content";
  entityId?: string;
  occurredAt?: number;
}

/** Statement to record an activity; composed into the caller's transaction. */
export function activityInsert(s: Session, input: ActivityInput): Statement {
  const now = s.now();
  const occurredAt = input.occurredAt ?? now;
  return {
    sql: `INSERT INTO activities (id, type, occurred_at, local_date, entity_type, entity_id, title, note,
            created_at, updated_at, device_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      uuidv7(now),
      input.type,
      occurredAt,
      localDate(occurredAt),
      input.entityType ?? null,
      input.entityId ?? null,
      input.title,
      input.note ?? "",
      now,
      now,
      s.deviceId,
    ],
  };
}

export interface ManualActivityInput {
  type: ActivityType;
  title: string;
  note?: string;
  /** Local calendar day, YYYY-MM-DD. Defaults to today. */
  date?: string;
}

/** "Registrar atividade": work done outside the app still counts. */
export async function logManualActivity(s: Session, input: ManualActivityInput): Promise<void> {
  const title = input.title.trim();
  if (!title) throw new ValidationError("Descreva a atividade.");
  const today = localDate(s.now());
  const date = input.date ?? today;
  if (date > today) throw new ValidationError("Atividades só podem ser registradas até hoje.");
  // Keep the current time of day for today; noon for past days (stable across DST).
  const [y, m, d] = date.split("-").map(Number);
  const occurredAt = date === today ? s.now() : new Date(y!, m! - 1, d!, 12).getTime();
  await s.driver.batch([activityInsert(s, { type: input.type, title, note: input.note, occurredAt })]);
}

export async function removeActivity(s: Session, id: string): Promise<void> {
  const now = s.now();
  // Only free entries can be removed; automatic ones are the record of real work.
  const res = await s.driver.batch([
    {
      sql: `UPDATE activities SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ?
            WHERE id = ? AND entity_id IS NULL AND deleted_at IS NULL`,
      params: [now, now, s.deviceId, id],
    },
  ]);
  if (res.rowsAffected === 0) throw new ValidationError("Só atividades registradas manualmente podem ser removidas.");
}

/**
 * Activities and work sessions as one feed. A session reads as its kind, the
 * content it was for and its length (labels are resolved in SQL so the feed
 * stays one ordered query).
 */
const FEED = `
  SELECT id, type, occurred_at, local_date, entity_type, entity_id, title, note, 1 AS time_known
  FROM activities WHERE deleted_at IS NULL
  UNION ALL
  SELECT w.id, 'work_session', w.started_at, w.local_date, 'session', w.id,
         CASE w.kind ${SESSION_LABEL_SQL} END
           || COALESCE(' · ' || c.title, '')
           || ' · ' || CASE WHEN w.minutes >= 60 THEN (w.minutes / 60) || ' h' || CASE WHEN w.minutes % 60 > 0 THEN ' ' || (w.minutes % 60) || ' min' ELSE '' END ELSE w.minutes || ' min' END,
         w.note, w.time_known
  FROM work_sessions w LEFT JOIN content_items c ON c.id = w.content_item_id AND c.deleted_at IS NULL
  WHERE w.deleted_at IS NULL`;

export async function recentActivities(s: Session, limit = 20): Promise<Activity[]> {
  const rows = await s.driver.select<ActivityRow>(`SELECT * FROM (${FEED}) ORDER BY occurred_at DESC LIMIT ?`, [limit]);
  return rows.map(map);
}

export async function activitiesOn(s: Session, date: string): Promise<Activity[]> {
  const rows = await s.driver.select<ActivityRow>(
    `SELECT * FROM (${FEED}) WHERE local_date = ? ORDER BY occurred_at DESC`,
    [date],
  );
  return rows.map(map);
}

export interface DailyCount {
  date: string;
  type: FeedType;
  n: number;
}

export async function dailyCounts(s: Session, fromDate: string): Promise<DailyCount[]> {
  return s.driver.select<DailyCount>(
    `SELECT local_date AS date, type, COUNT(*) AS n FROM activities
     WHERE deleted_at IS NULL AND local_date >= ? GROUP BY local_date, type
     UNION ALL
     SELECT local_date, 'work_session', COUNT(*) FROM work_sessions
     WHERE deleted_at IS NULL AND local_date >= ? GROUP BY local_date`,
    [fromDate, fromDate],
  );
}

/** Every day that ever had activity — needed for the all-time best streak. */
export async function allActiveDates(s: Session): Promise<string[]> {
  const rows = await s.driver.select<{ d: string }>(
    `SELECT local_date AS d FROM activities WHERE deleted_at IS NULL
     UNION SELECT local_date FROM work_sessions WHERE deleted_at IS NULL ORDER BY d`,
  );
  return rows.map((r) => r.d);
}
