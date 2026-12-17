import { uuidv7 } from "@/lib/ids";
import { addDaysTo, daysBetween, periodContaining, previousPeriod, type Period, type PeriodKind } from "@/lib/period";
import { wallTimeToUtc, zonedDate } from "@/lib/zoned";
import type { SqlValue, Statement } from "../db/types";
import { ValidationError, type Session } from "../session";
import { PLATFORMS, STAGE_LABEL, type Platform, type Stage } from "./content";

/**
 * Creator Productivity (docs/SPEC-EXPANSION.md §7, ADR 0005). Every number is
 * counted from what the creator did inside CreatorDoc: activities, stage moves
 * in the content history and work sessions recorded by hand. Nothing is
 * estimated and nothing outside the app is watched.
 */

// ─── Work sessions ──────────────────────────────────────────────────────────

import { SESSION_KINDS, type SessionKind } from "./sessionKinds";

export { SESSION_KINDS, SESSION_KIND_LABEL, type SessionKind } from "./sessionKinds";

export interface WorkSession {
  id: string;
  kind: SessionKind;
  contentId: string | null;
  contentTitle: string | null;
  startedAt: number;
  /** False when the creator gave no start time (startedAt is then noon). */
  timeKnown: boolean;
  date: string;
  minutes: number;
  note: string;
}

export interface WorkSessionInput {
  kind: SessionKind;
  minutes: number;
  /** Day the work happened, in the user's zone. */
  date: string;
  /** Start time in minutes after midnight, when known. */
  startMinutes?: number | null;
  contentId?: string | null;
  note?: string;
}

function validateSession(s: Session, input: WorkSessionInput): void {
  if (!SESSION_KINDS.some((k) => k.id === input.kind)) throw new ValidationError("Tipo de sessão inválido.");
  if (!Number.isInteger(input.minutes) || input.minutes < 1 || input.minutes > 1440) {
    throw new ValidationError("A duração precisa ficar entre 1 minuto e 24 horas.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new ValidationError("Data inválida.");
  if (input.date > zonedDate(s.now(), s.tz())) throw new ValidationError("Registre só o que já aconteceu.");
  const start = input.startMinutes;
  if (start != null && (!Number.isInteger(start) || start < 0 || start >= 1440)) {
    throw new ValidationError("Horário inválido.");
  }
}

export async function logWorkSession(s: Session, input: WorkSessionInput): Promise<string> {
  validateSession(s, input);
  if (input.contentId) {
    const rows = await s.driver.select("SELECT 1 FROM content_items WHERE id = ? AND deleted_at IS NULL", [input.contentId]);
    if (rows.length === 0) throw new ValidationError("Este conteúdo não existe mais.");
  }
  const now = s.now();
  const id = uuidv7(now);
  const startedAt = wallTimeToUtc(input.date, input.startMinutes ?? 12 * 60, s.tz());
  await s.driver.batch([
    {
      sql: `INSERT INTO work_sessions (id, kind, content_item_id, started_at, time_known, local_date, minutes, note, created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        id,
        input.kind,
        input.contentId ?? null,
        startedAt,
        input.startMinutes == null ? 0 : 1,
        input.date,
        input.minutes,
        (input.note ?? "").trim().slice(0, 500),
        now,
        now,
        s.deviceId,
      ],
    },
  ]);
  return id;
}

async function setSessionDeleted(s: Session, id: string, deleted: boolean): Promise<void> {
  const now = s.now();
  const res = await s.driver.batch([
    {
      sql: `UPDATE work_sessions SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ?
            WHERE id = ? AND deleted_at IS ${deleted ? "NULL" : "NOT NULL"}`,
      params: [deleted ? now : null, now, s.deviceId, id],
    },
  ]);
  if (res.rowsAffected === 0) throw new ValidationError("Esta sessão não existe mais.");
}

/** Soft delete, so the interface can offer "Desfazer". */
export const removeWorkSession = (s: Session, id: string) => setSessionDeleted(s, id, true);
export const restoreWorkSession = (s: Session, id: string) => setSessionDeleted(s, id, false);

interface SessionRow {
  id: string;
  kind: SessionKind;
  content_item_id: string | null;
  content_title: string | null;
  started_at: number;
  time_known: number;
  local_date: string;
  minutes: number;
  note: string;
}

export async function listWorkSessions(s: Session, from: string, to: string): Promise<WorkSession[]> {
  const rows = await s.driver.select<SessionRow>(
    `SELECT w.id, w.kind, w.content_item_id, c.title AS content_title, w.started_at, w.time_known, w.local_date, w.minutes, w.note
     FROM work_sessions w LEFT JOIN content_items c ON c.id = w.content_item_id AND c.deleted_at IS NULL
     WHERE w.deleted_at IS NULL AND w.local_date >= ? AND w.local_date < ?
     ORDER BY w.local_date DESC, w.started_at DESC, w.rowid DESC`,
    [from, to],
  );
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    contentId: r.content_item_id,
    contentTitle: r.content_title,
    startedAt: r.started_at,
    timeKnown: r.time_known === 1,
    date: r.local_date,
    minutes: r.minutes,
    note: r.note,
  }));
}

// ─── Period metrics ─────────────────────────────────────────────────────────

export interface PeriodMetrics {
  ideasCreated: number;
  /** Contents that left Roteirização forward. */
  scriptsWritten: number;
  /** Contents that reached Pronto or Publicado. */
  contentProduced: number;
  contentPublished: number;
  publishedByPlatform: Record<Platform, number>;
  workSessions: number;
  workMinutes: number;
  minutesByKind: Partial<Record<SessionKind, number>>;
  activeDays: number;
  tasksDone: number;
}

const FORWARD_FROM_SCRIPTING = "('recording', 'editing', 'review', 'ready', 'published')";

const one = async (s: Session, sql: string, params: SqlValue[]) =>
  (await s.driver.select<{ n: number | null }>(sql, params))[0]?.n ?? 0;

/** Everything counted between two days of the user's calendar (end exclusive). */
export async function measure(s: Session, from: string, to: string): Promise<PeriodMetrics> {
  const tz = s.tz();
  const startMs = wallTimeToUtc(from, 0, tz);
  const endMs = wallTimeToUtc(to, 0, tz);
  const days = [from, to];
  const ms = [startMs, endMs];

  const ideasCreated = await one(
    s,
    "SELECT COUNT(*) AS n FROM activities WHERE deleted_at IS NULL AND type = 'idea_created' AND local_date >= ? AND local_date < ?",
    days,
  );
  const contentPublished = await one(
    s,
    "SELECT COUNT(*) AS n FROM activities WHERE deleted_at IS NULL AND type = 'content_published' AND local_date >= ? AND local_date < ?",
    days,
  );
  const byPlatform = await s.driver.select<{ platform: Platform; n: number }>(
    `SELECT p.platform, COUNT(DISTINCT a.entity_id) AS n
     FROM activities a JOIN content_platforms p ON p.content_item_id = a.entity_id AND p.deleted_at IS NULL
     WHERE a.deleted_at IS NULL AND a.type = 'content_published' AND a.local_date >= ? AND a.local_date < ?
     GROUP BY p.platform`,
    days,
  );
  const scriptsWritten = await one(
    s,
    `SELECT COUNT(DISTINCT h.content_item_id) AS n FROM content_history h
     JOIN content_items c ON c.id = h.content_item_id AND c.deleted_at IS NULL
     WHERE h.deleted_at IS NULL AND h.field = 'stage' AND h.old_value = 'scripting'
       AND h.new_value IN ${FORWARD_FROM_SCRIPTING} AND h.created_at >= ? AND h.created_at < ?`,
    ms,
  );
  const contentProduced = await one(
    s,
    `SELECT COUNT(DISTINCT h.content_item_id) AS n FROM content_history h
     JOIN content_items c ON c.id = h.content_item_id AND c.deleted_at IS NULL
     WHERE h.deleted_at IS NULL AND h.field = 'stage' AND h.new_value IN ('ready', 'published')
       AND (h.old_value IS NULL OR h.old_value NOT IN ('ready', 'published'))
       AND h.created_at >= ? AND h.created_at < ?`,
    ms,
  );
  const tasksDone = await one(
    s,
    `SELECT COUNT(*) AS n FROM content_history h JOIN content_items c ON c.id = h.content_item_id AND c.deleted_at IS NULL
     WHERE h.deleted_at IS NULL AND h.field = 'task_done' AND h.created_at >= ? AND h.created_at < ?`,
    ms,
  );
  const kinds = await s.driver.select<{ kind: SessionKind; n: number; minutes: number }>(
    `SELECT kind, COUNT(*) AS n, SUM(minutes) AS minutes FROM work_sessions
     WHERE deleted_at IS NULL AND local_date >= ? AND local_date < ? GROUP BY kind`,
    days,
  );
  const activeDays = await one(
    s,
    `SELECT COUNT(*) AS n FROM (
       SELECT local_date FROM activities WHERE deleted_at IS NULL AND local_date >= ? AND local_date < ?
       UNION SELECT local_date FROM work_sessions WHERE deleted_at IS NULL AND local_date >= ? AND local_date < ?)`,
    [...days, ...days],
  );

  const publishedByPlatform = Object.fromEntries(PLATFORMS.map((p) => [p, 0])) as Record<Platform, number>;
  for (const r of byPlatform) publishedByPlatform[r.platform] = r.n;
  const minutesByKind: Partial<Record<SessionKind, number>> = {};
  for (const k of kinds) minutesByKind[k.kind] = k.minutes;

  return {
    ideasCreated,
    scriptsWritten,
    contentProduced,
    contentPublished,
    publishedByPlatform,
    workSessions: kinds.reduce((sum, k) => sum + k.n, 0),
    workMinutes: kinds.reduce((sum, k) => sum + k.minutes, 0),
    minutesByKind,
    activeDays,
    tasksDone,
  };
}

/** What is waiting right now, not tied to a period. */
export interface Backlog {
  pendingTasks: number;
  scheduledAhead: number;
  inProduction: number;
  approvedIdeas: number;
}

export async function backlog(s: Session): Promise<Backlog> {
  const pendingTasks = await one(
    s,
    `SELECT COUNT(*) AS n FROM tasks t JOIN content_items c ON c.id = t.content_item_id
     WHERE t.deleted_at IS NULL AND t.is_done = 0 AND c.deleted_at IS NULL AND c.status NOT IN ('published', 'cancelled')`,
    [],
  );
  const scheduledAhead = await one(
    s,
    `SELECT COUNT(*) AS n FROM content_items WHERE deleted_at IS NULL AND status NOT IN ('published', 'cancelled')
       AND scheduled_at >= ?`,
    [wallTimeToUtc(zonedDate(s.now(), s.tz()), 0, s.tz())],
  );
  const inProduction = await one(
    s,
    `SELECT COUNT(*) AS n FROM content_items WHERE deleted_at IS NULL AND status != 'cancelled'
       AND stage IN ('scripting', 'recording', 'editing', 'review')`,
    [],
  );
  const approvedIdeas = await one(s, "SELECT COUNT(*) AS n FROM ideas WHERE deleted_at IS NULL AND status = 'approved'", []);
  return { pendingTasks, scheduledAhead, inProduction, approvedIdeas };
}

// ─── Goals ──────────────────────────────────────────────────────────────────

export const GOAL_METRICS = [
  { id: "content_published", label: "Publicações", noun: ["publicação", "publicações"] },
  { id: "content_produced", label: "Conteúdos produzidos", noun: ["conteúdo produzido", "conteúdos produzidos"] },
  { id: "scripts_written", label: "Roteiros concluídos", noun: ["roteiro", "roteiros"] },
  { id: "ideas_created", label: "Ideias registradas", noun: ["ideia", "ideias"] },
  { id: "work_sessions", label: "Sessões de trabalho", noun: ["sessão", "sessões"] },
  { id: "work_minutes", label: "Horas de trabalho", noun: ["hora", "horas"] },
  { id: "active_days", label: "Dias ativos", noun: ["dia ativo", "dias ativos"] },
] as const;
export type GoalMetric = (typeof GOAL_METRICS)[number]["id"];

export interface Goal {
  id: string;
  period: PeriodKind;
  metric: GoalMetric;
  /** Stored in the metric's unit; work_minutes is in minutes. */
  target: number;
  platform: Platform | null;
  createdAt: number;
}

export interface GoalInput {
  period: PeriodKind;
  metric: GoalMetric;
  target: number;
  platform?: Platform | null;
}

function validateGoal(input: GoalInput): void {
  if (input.period !== "week" && input.period !== "month") throw new ValidationError("Período inválido.");
  if (!GOAL_METRICS.some((m) => m.id === input.metric)) throw new ValidationError("Métrica inválida.");
  if (!Number.isInteger(input.target) || input.target < 1) throw new ValidationError("A meta precisa ser um número inteiro maior que zero.");
  const max = input.metric === "active_days" ? (input.period === "week" ? 7 : 31) : input.metric === "work_minutes" ? 100_000 : 1000;
  if (input.target > max) throw new ValidationError(`O máximo para esta meta é ${input.metric === "work_minutes" ? max / 60 : max}.`);
  if (input.platform != null) {
    if (input.metric !== "content_published") throw new ValidationError("Só metas de publicação podem ser por plataforma.");
    if (!PLATFORMS.includes(input.platform)) throw new ValidationError("Plataforma inválida.");
  }
}

interface GoalRow {
  id: string;
  period: PeriodKind;
  metric: GoalMetric;
  target: number;
  platform: Platform | null;
  created_at: number;
}

const mapGoal = (r: GoalRow): Goal => ({
  id: r.id,
  period: r.period,
  metric: r.metric,
  target: r.target,
  platform: r.platform,
  createdAt: r.created_at,
});

export async function listGoals(s: Session): Promise<Goal[]> {
  const rows = await s.driver.select<GoalRow>(
    `SELECT id, period, metric, target, platform, created_at FROM goals
     WHERE deleted_at IS NULL AND is_active = 1 ORDER BY period DESC, created_at`,
  );
  return rows.map(mapGoal);
}

async function assertNoTwin(s: Session, input: GoalInput, exceptId?: string): Promise<void> {
  const twins = await s.driver.select(
    `SELECT 1 FROM goals WHERE deleted_at IS NULL AND is_active = 1 AND period = ? AND metric = ?
       AND platform IS ? AND id IS NOT ?`,
    [input.period, input.metric, input.platform ?? null, exceptId ?? null],
  );
  if (twins.length) throw new ValidationError("Já existe uma meta igual a esta. Ajuste a que existe.");
}

export async function createGoal(s: Session, input: GoalInput): Promise<string> {
  validateGoal(input);
  await assertNoTwin(s, input);
  const now = s.now();
  const id = uuidv7(now);
  await s.driver.batch([
    {
      sql: `INSERT INTO goals (id, period, metric, target, platform, created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [id, input.period, input.metric, input.target, input.platform ?? null, now, now, s.deviceId],
    },
  ]);
  return id;
}

export async function updateGoalTarget(s: Session, id: string, target: number): Promise<void> {
  const [row] = await s.driver.select<GoalRow>(
    "SELECT id, period, metric, target, platform, created_at FROM goals WHERE id = ? AND deleted_at IS NULL",
    [id],
  );
  if (!row) throw new ValidationError("Esta meta não existe mais.");
  validateGoal({ period: row.period, metric: row.metric, target, platform: row.platform });
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE goals SET target = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
      params: [target, now, s.deviceId, id],
    },
  ]);
}

async function setGoalDeleted(s: Session, id: string, deleted: boolean): Promise<void> {
  const now = s.now();
  const res = await s.driver.batch([
    {
      sql: `UPDATE goals SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ?
            WHERE id = ? AND deleted_at IS ${deleted ? "NULL" : "NOT NULL"}`,
      params: [deleted ? now : null, now, s.deviceId, id],
    },
  ]);
  if (res.rowsAffected === 0) throw new ValidationError("Esta meta não existe mais.");
}

export const removeGoal = (s: Session, id: string) => setGoalDeleted(s, id, true);
export const restoreGoal = (s: Session, id: string) => setGoalDeleted(s, id, false);

export function goalValue(goal: Pick<Goal, "metric" | "platform">, m: PeriodMetrics): number {
  switch (goal.metric) {
    case "content_published":
      return goal.platform ? m.publishedByPlatform[goal.platform] : m.contentPublished;
    case "content_produced":
      return m.contentProduced;
    case "scripts_written":
      return m.scriptsWritten;
    case "ideas_created":
      return m.ideasCreated;
    case "work_sessions":
      return m.workSessions;
    case "work_minutes":
      return m.workMinutes;
    case "active_days":
      return m.activeDays;
  }
}

export interface GoalPeriodResult {
  period: Period;
  value: number;
  achieved: boolean;
}

export interface GoalProgress {
  goal: Goal;
  current: GoalPeriodResult;
  /** Closed periods since the goal existed, most recent first (up to 8). */
  history: GoalPeriodResult[];
}

/**
 * Progress of every active goal in the current period, plus the closed periods
 * since the goal was created: a goal never "misses" a period before it existed.
 */
export async function goalProgress(s: Session, weekStartsOn: 0 | 1, historyLength = 8): Promise<GoalProgress[]> {
  const goals = await listGoals(s);
  const tz = s.tz();
  const today = zonedDate(s.now(), tz);
  const cache = new Map<string, PeriodMetrics>();
  const metricsFor = async (p: Period) => {
    const key = `${p.start}/${p.end}`;
    let m = cache.get(key);
    if (!m) {
      m = await measure(s, p.start, p.end);
      cache.set(key, m);
    }
    return m;
  };

  const out: GoalProgress[] = [];
  for (const goal of goals) {
    const createdDay = zonedDate(goal.createdAt, tz);
    const currentPeriod = periodContaining(today, goal.period, weekStartsOn);
    const value = goalValue(goal, await metricsFor(currentPeriod));
    const history: GoalPeriodResult[] = [];
    let p = previousPeriod(currentPeriod, weekStartsOn);
    while (history.length < historyLength && p.end > createdDay) {
      const v = goalValue(goal, await metricsFor(p));
      history.push({ period: p, value: v, achieved: v >= goal.target });
      p = previousPeriod(p, weekStartsOn);
    }
    out.push({ goal, current: { period: currentPeriod, value, achieved: value >= goal.target }, history });
  }
  return out;
}

// ─── Time in each stage ─────────────────────────────────────────────────────

export const FLOW_STAGES = ["scripting", "recording", "editing", "review", "ready"] as const satisfies readonly Stage[];
export type FlowStage = (typeof FLOW_STAGES)[number];

export interface StageTime {
  stage: FlowStage;
  label: string;
  /** Median days spent by contents that left this stage in the window. */
  medianDays: number | null;
  samples: number;
  /** Contents in this stage now, and how long the oldest one has waited. */
  current: number;
  oldestCurrentDays: number | null;
}

interface StageEvent {
  content_item_id: string;
  new_value: string;
  created_at: number;
}

const median = (xs: number[]) => {
  if (xs.length === 0) return null;
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

const DAY_MS = 86_400_000;

/** From the content history: how long work stays in each production stage. */
export async function stageTimes(s: Session, windowDays = 90): Promise<StageTime[]> {
  const now = s.now();
  const since = now - windowDays * DAY_MS;
  const events = await s.driver.select<StageEvent>(
    `SELECT h.content_item_id, h.new_value, h.created_at FROM content_history h
     JOIN content_items c ON c.id = h.content_item_id AND c.deleted_at IS NULL
     WHERE h.deleted_at IS NULL AND h.field IN ('created', 'stage') AND h.new_value IS NOT NULL
     ORDER BY h.content_item_id, h.created_at, h.rowid`,
  );
  const current = await s.driver.select<{ id: string; stage: string }>(
    "SELECT id, stage FROM content_items WHERE deleted_at IS NULL AND status != 'cancelled'",
  );
  const stageNow = new Map(current.map((c) => [c.id, c.stage]));

  const durations = new Map<string, number[]>();
  const waiting = new Map<string, number[]>();
  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    const next = events[i + 1];
    const sameItem = next && next.content_item_id === e.content_item_id;
    if (sameItem) {
      if (next.created_at >= since && next.new_value !== e.new_value) {
        durations.set(e.new_value, [...(durations.get(e.new_value) ?? []), (next.created_at - e.created_at) / DAY_MS]);
      }
    } else if (stageNow.get(e.content_item_id) === e.new_value) {
      waiting.set(e.new_value, [...(waiting.get(e.new_value) ?? []), (now - e.created_at) / DAY_MS]);
    }
  }

  return FLOW_STAGES.map((stage) => {
    const d = durations.get(stage) ?? [];
    const w = waiting.get(stage) ?? [];
    const m = median(d);
    return {
      stage,
      label: STAGE_LABEL[stage],
      medianDays: m === null ? null : Math.round(m * 10) / 10,
      samples: d.length,
      current: w.length,
      oldestCurrentDays: w.length ? Math.floor(Math.max(...w)) : null,
    };
  });
}

// ─── Workflow insights ──────────────────────────────────────────────────────

export interface Insight {
  /** Stable identity for feedback: kind + subject. */
  kind: "ideas_waiting" | "bottleneck" | "stalled" | "frequency_drop" | "below_plan";
  subject: string;
  title: string;
  /** The recorded data the insight rests on, stated plainly. */
  evidence: string;
  action?: { label: string; module: "ideavault" | "production" | "calendar" };
}

export interface InsightInput {
  stages: StageTime[];
  approvedIdeas: number;
  oldestApprovedDays: number | null;
  /** Publications in the last 28 days and in the 28 before. */
  publishedRecent: number;
  publishedBefore: number;
  /** Days since the first thing ever recorded. */
  historyDays: number;
  plannedPerWeek: number | null;
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;
const days = (n: number) => plural(Math.round(n), "dia", "dias");

/**
 * Observations drawn only from recorded data, in neutral language. Each rule
 * needs enough data to say anything (spec §7: no unsupported diagnoses).
 */
export function buildInsights(i: InsightInput): Insight[] {
  const out: Insight[] = [];

  if (i.approvedIdeas >= 5 && (i.oldestApprovedDays ?? 0) >= 30) {
    out.push({
      kind: "ideas_waiting",
      subject: "approved",
      title: `${plural(i.approvedIdeas, "ideia aprovada espera", "ideias aprovadas esperam")} para virar conteúdo`,
      evidence: `A mais antiga foi aprovada há ${days(i.oldestApprovedDays!)}. Ideias aprovadas que ficam paradas podem perder o momento.`,
      action: { label: "Abrir IdeaVault", module: "ideavault" },
    });
  }

  const measured = i.stages.filter((s) => s.samples >= 3 && s.medianDays !== null);
  if (measured.length >= 2) {
    const sorted = [...measured].sort((a, b) => b.medianDays! - a.medianDays!);
    const [top, second] = sorted;
    if (top!.medianDays! >= 2 && top!.medianDays! >= 1.5 * second!.medianDays!) {
      out.push({
        kind: "bottleneck",
        subject: top!.stage,
        title: `${top!.label} é a etapa mais longa do seu fluxo`,
        evidence: `Nos últimos 90 dias, um conteúdo costumou ficar ${days(top!.medianDays!)} em ${top!.label}, contra ${days(second!.medianDays!)} em ${second!.label}, a segunda etapa mais longa (mediana de ${plural(top!.samples, "conteúdo", "conteúdos")}).`,
        action: { label: "Abrir Production Board", module: "production" },
      });
    }
  }

  for (const st of i.stages) {
    // "Pronto" is waiting for a publication date, not stuck work.
    if (st.stage === "ready" || !st.current || st.oldestCurrentDays === null) continue;
    const typical = st.samples >= 3 && st.medianDays ? st.medianDays : null;
    const limit = Math.max(14, typical ? typical * 2 : 14);
    if (st.oldestCurrentDays >= limit) {
      out.push({
        kind: "stalled",
        subject: st.stage,
        title: `Há conteúdo parado em ${st.label} há ${days(st.oldestCurrentDays)}`,
        evidence: typical
          ? `Normalmente um conteúdo fica ${days(typical)} nessa etapa.`
          : `${plural(st.current, "conteúdo está", "conteúdos estão")} nessa etapa agora.`,
        action: { label: "Abrir Production Board", module: "production" },
      });
    }
  }

  if (i.historyDays >= 56 && i.publishedBefore >= 3 && i.publishedRecent <= i.publishedBefore / 2) {
    out.push({
      kind: "frequency_drop",
      subject: "published",
      title: "Sua frequência de publicação caiu",
      evidence: `${plural(i.publishedRecent, "publicação", "publicações")} nas últimas 4 semanas, contra ${plural(i.publishedBefore, "publicação", "publicações")} nas 4 semanas anteriores.`,
      action: { label: "Abrir calendário", module: "calendar" },
    });
  }

  if (i.plannedPerWeek && i.historyDays >= 28) {
    const perWeek = i.publishedRecent / 4;
    if (perWeek < i.plannedPerWeek) {
      out.push({
        kind: "below_plan",
        subject: String(i.plannedPerWeek),
        title: "Abaixo da frequência que você planejou",
        evidence: `Seu perfil diz ${plural(i.plannedPerWeek, "publicação", "publicações")} por semana; nas últimas 4 semanas a média foi ${perWeek.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}.`,
        action: { label: "Abrir calendário", module: "calendar" },
      });
    }
  }
  return out;
}

export interface ShownInsight extends Insight {
  markedUseful: boolean;
}

/** A dismissed insight stays hidden this long, then may return if still true. */
export const DISMISS_DAYS = 30;

export async function listInsights(s: Session, plannedPerWeek: number | null): Promise<ShownInsight[]> {
  const now = s.now();
  const today = zonedDate(now, s.tz());
  const stages = await stageTimes(s);
  const [approved] = await s.driver.select<{ n: number; oldest: number | null }>(
    `SELECT COUNT(*) AS n, MIN(updated_at) AS oldest FROM ideas WHERE deleted_at IS NULL AND status = 'approved'`,
  );
  const recent = await measure(s, addDaysTo(today, -27), addDaysTo(today, 1));
  const before = await measure(s, addDaysTo(today, -55), addDaysTo(today, -27));
  const [first] = await s.driver.select<{ d: string | null }>(
    `SELECT MIN(d) AS d FROM (SELECT MIN(local_date) AS d FROM activities WHERE deleted_at IS NULL
       UNION ALL SELECT MIN(local_date) FROM work_sessions WHERE deleted_at IS NULL)`,
  );
  const insights = buildInsights({
    stages,
    approvedIdeas: approved?.n ?? 0,
    oldestApprovedDays: approved?.oldest ? Math.floor((now - approved.oldest) / DAY_MS) : null,
    publishedRecent: recent.contentPublished,
    publishedBefore: before.contentPublished,
    historyDays: first?.d ? daysBetween(first.d, today) : 0,
    plannedPerWeek,
  });

  const feedback = await s.driver.select<{ kind: string; subject: string; verdict: string; created_at: number }>(
    `SELECT kind, subject, verdict, created_at FROM recommendation_feedback WHERE deleted_at IS NULL ORDER BY created_at`,
  );
  const last = new Map(feedback.map((f) => [`${f.kind}/${f.subject}`, f]));
  return insights
    .filter((i) => {
      const f = last.get(`${i.kind}/${i.subject}`);
      return !(f?.verdict === "dismissed" && now - f.created_at < DISMISS_DAYS * DAY_MS);
    })
    .map((i) => ({ ...i, markedUseful: last.get(`${i.kind}/${i.subject}`)?.verdict === "useful" }));
}

export async function recordFeedback(s: Session, insight: Insight, verdict: "useful" | "dismissed"): Promise<string> {
  const now = s.now();
  const id = uuidv7(now);
  const statement: Statement = {
    sql: `INSERT INTO recommendation_feedback (id, kind, subject, verdict, evidence, created_at, updated_at, device_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [id, insight.kind, insight.subject, verdict, `${insight.title}. ${insight.evidence}`, now, now, s.deviceId],
  };
  await s.driver.batch([statement]);
  return id;
}

/** Undo a feedback entry (soft delete). */
export async function undoFeedback(s: Session, id: string): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: `UPDATE recommendation_feedback SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ?
            WHERE id = ? AND deleted_at IS NULL`,
      params: [now, now, s.deviceId, id],
    },
  ]);
}
