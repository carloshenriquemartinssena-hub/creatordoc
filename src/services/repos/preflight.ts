import { uuidv7 } from "@/lib/ids";
import type { SqlValue, Statement } from "../db/types";
import { runCover, type CoverInput, type CoverMetrics } from "../preflight/cover";
import { runHook } from "../preflight/hook";
import { runQuality } from "../preflight/quality";
import {
  ANALYSES,
  METHODOLOGY,
  type AnalysisId,
  type Criterion,
  type FindingDraft,
  type FindingField,
  type FindingKind,
  type PreflightInputs,
} from "../preflight/types";
import { ValidationError, type Session } from "../session";
import { getContent, PLATFORMS, updateContent, type Platform } from "./content";
import { getIdea, updateIdea } from "./ideas";
import { getProfile } from "./profile";

/**
 * Creator Preflight (plan §4). A review checks one subject for one platform.
 * Each evaluation is stored as a run with the materials it read, so reports
 * keep their meaning after the content changes. Preflight never publishes and
 * never touches files: the only write outside its tables is applying a
 * suggestion the person accepted, to the same text field it came from.
 */

export type SubjectType = "content" | "idea";
export type FindingState = "open" | "applied" | "dismissed" | "resolved";

export const FINDING_STATE_LABEL: Record<FindingState, string> = {
  open: "Aberto",
  applied: "Aplicado",
  dismissed: "Dispensado",
  resolved: "Resolvido",
};

export type ReviewState = "draft" | "issues" | "partial" | "opportunities" | "ready" | "approved";

export const REVIEW_STATE_LABEL: Record<ReviewState, string> = {
  draft: "Sem avaliação",
  issues: "Com problemas objetivos",
  partial: "Parcial",
  opportunities: "Com oportunidades",
  ready: "Pronta",
  approved: "Aprovada por você",
};

export interface ReviewSummary {
  id: string;
  subjectType: SubjectType;
  subjectId: string;
  /** Current title of the subject, or the snapshot when it was deleted. */
  title: string;
  subjectExists: boolean;
  platform: Platform;
  format: string;
  approvedAt: number | null;
  approvalNote: string;
  runCount: number;
  lastRunAt: number | null;
  open: Record<FindingKind, number>;
  /** Analyses that could not run in the last evaluation. */
  partial: boolean;
  state: ReviewState;
  createdAt: number;
  updatedAt: number;
}

export interface RunInfo {
  id: string;
  number: number;
  methodology: string;
  inputs: PreflightInputs & { covers?: Omit<CoverInput, "metrics">[] };
  analyses: { id: AnalysisId; ran: boolean; reason?: string }[];
  criteria: Criterion[];
  opening: string;
  limitations: string[];
  createdAt: number;
}

export interface Finding {
  id: string;
  runId: string;
  analysis: AnalysisId;
  rule: string;
  kind: FindingKind;
  field: FindingField;
  title: string;
  evidence: string;
  why: string;
  action: string;
  reference: string;
  suggestion: string | null;
  source: "rule" | "ai";
  state: FindingState;
  note: string;
  createdAt: number;
}

export interface Cover {
  id: string;
  label: string;
  fileName: string;
  width: number;
  height: number;
  bytes: number;
  preview: string;
  metrics: CoverMetrics;
  createdAt: number;
}

export interface ReviewDetail extends ReviewSummary {
  runs: { id: string; number: number; createdAt: number; methodology: string }[];
  run: RunInfo | null;
  findings: Finding[];
  covers: Cover[];
}

// ─── Reading ────────────────────────────────────────────────────────────────

interface ReviewRow {
  id: string;
  subject_type: SubjectType;
  subject_id: string;
  platform: Platform;
  format: string;
  title: string;
  current_title: string | null;
  approved_at: number | null;
  approval_note: string;
  run_count: number;
  last_run_at: number | null;
  last_run_analyses: string | null;
  open_objective: number;
  open_opportunity: number;
  open_subjective: number;
  created_at: number;
  updated_at: number;
}

const SELECT_REVIEW = `
  SELECT r.id, r.subject_type, r.subject_id, r.platform, r.format, r.title, r.approved_at, r.approval_note,
         r.created_at, r.updated_at,
         CASE r.subject_type
           WHEN 'content' THEN (SELECT title FROM content_items WHERE id = r.subject_id AND deleted_at IS NULL)
           ELSE (SELECT title FROM ideas WHERE id = r.subject_id AND deleted_at IS NULL) END AS current_title,
         (SELECT COUNT(*) FROM preflight_runs WHERE review_id = r.id AND deleted_at IS NULL) AS run_count,
         lr.created_at AS last_run_at, lr.analyses AS last_run_analyses,
         (SELECT COUNT(*) FROM preflight_findings f WHERE f.run_id = lr.id AND f.deleted_at IS NULL AND f.state = 'open' AND f.kind = 'objective') AS open_objective,
         (SELECT COUNT(*) FROM preflight_findings f WHERE f.run_id = lr.id AND f.deleted_at IS NULL AND f.state = 'open' AND f.kind = 'opportunity') AS open_opportunity,
         (SELECT COUNT(*) FROM preflight_findings f WHERE f.run_id = lr.id AND f.deleted_at IS NULL AND f.state = 'open' AND f.kind = 'subjective') AS open_subjective
  FROM preflight_reviews r
  LEFT JOIN preflight_runs lr ON lr.id = (
    SELECT id FROM preflight_runs WHERE review_id = r.id AND deleted_at IS NULL ORDER BY number DESC LIMIT 1)`;

function parseJson<T>(text: string | null, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

/** The state shown on the dashboard, in the order the plan asks for (§4.1). */
export function reviewState(r: Pick<ReviewSummary, "approvedAt" | "runCount" | "open" | "partial">): ReviewState {
  if (r.approvedAt != null) return "approved";
  if (r.runCount === 0) return "draft";
  if (r.open.objective > 0) return "issues";
  if (r.partial) return "partial";
  if (r.open.opportunity > 0 || r.open.subjective > 0) return "opportunities";
  return "ready";
}

function mapReview(r: ReviewRow): ReviewSummary {
  const analyses = parseJson<{ ran?: { ran: boolean }[] }>(r.last_run_analyses, {});
  // The persona simulation is optional (it needs a connected AI): skipping it
  // does not make a review partial.
  const partial = (analyses.ran ?? []).some((a) => !a.ran && (a as { id?: string }).id !== "persona");
  const base = {
    id: r.id,
    subjectType: r.subject_type,
    subjectId: r.subject_id,
    title: r.current_title ?? r.title,
    subjectExists: r.current_title != null,
    platform: r.platform,
    format: r.format,
    approvedAt: r.approved_at,
    approvalNote: r.approval_note,
    runCount: r.run_count,
    lastRunAt: r.last_run_at,
    open: { objective: r.open_objective, opportunity: r.open_opportunity, subjective: r.open_subjective },
    partial,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
  return { ...base, state: reviewState(base) };
}

export async function listReviews(s: Session): Promise<ReviewSummary[]> {
  const rows = await s.driver.select<ReviewRow>(`${SELECT_REVIEW} WHERE r.deleted_at IS NULL ORDER BY r.updated_at DESC`);
  return rows.map(mapReview);
}

export async function reviewsFor(s: Session, subjectType: SubjectType, subjectId: string): Promise<ReviewSummary[]> {
  const rows = await s.driver.select<ReviewRow>(
    `${SELECT_REVIEW} WHERE r.deleted_at IS NULL AND r.subject_type = ? AND r.subject_id = ? ORDER BY r.updated_at DESC`,
    [subjectType, subjectId],
  );
  return rows.map(mapReview);
}

/** Cards in Revisão or Pronto para publicar that no review has approved yet. */
export async function awaitingReview(s: Session): Promise<{ id: string; title: string; stage: string; reviewId: string | null }[]> {
  return s.driver.select(
    `SELECT c.id, c.title, c.stage,
            (SELECT r.id FROM preflight_reviews r WHERE r.subject_type = 'content' AND r.subject_id = c.id
               AND r.deleted_at IS NULL ORDER BY r.updated_at DESC LIMIT 1) AS reviewId
     FROM content_items c
     WHERE c.deleted_at IS NULL AND c.status <> 'cancelled' AND c.stage IN ('review', 'ready')
       AND NOT EXISTS (SELECT 1 FROM preflight_reviews r WHERE r.subject_type = 'content' AND r.subject_id = c.id
                         AND r.deleted_at IS NULL AND r.approved_at IS NOT NULL)
     ORDER BY CASE c.stage WHEN 'review' THEN 0 ELSE 1 END, c.updated_at DESC
     LIMIT 50`,
  );
}

interface FindingRow {
  id: string;
  run_id: string;
  analysis: AnalysisId;
  rule: string;
  kind: FindingKind;
  field: FindingField;
  title: string;
  evidence: string;
  why: string;
  action: string;
  reference: string;
  suggestion: string | null;
  source: "rule" | "ai";
  state: FindingState;
  note: string;
  created_at: number;
}

const mapFinding = (r: FindingRow): Finding => ({
  id: r.id,
  runId: r.run_id,
  analysis: r.analysis,
  rule: r.rule,
  kind: r.kind,
  field: r.field,
  title: r.title,
  evidence: r.evidence,
  why: r.why,
  action: r.action,
  reference: r.reference,
  suggestion: r.suggestion,
  source: r.source,
  state: r.state,
  note: r.note,
  createdAt: r.created_at,
});

const KIND_ORDER: Record<FindingKind, number> = { objective: 0, opportunity: 1, subjective: 2 };

/** Objective issues first, then opportunities, then subjective suggestions (§4.6). */
export function sortFindings(list: Finding[]): Finding[] {
  return [...list].sort(
    (a, b) =>
      Number(a.state !== "open") - Number(b.state !== "open") ||
      KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
      ANALYSES.indexOf(a.analysis) - ANALYSES.indexOf(b.analysis) ||
      a.createdAt - b.createdAt,
  );
}

export async function getReview(s: Session, id: string, runId?: string): Promise<ReviewDetail | null> {
  const [row] = await s.driver.select<ReviewRow>(`${SELECT_REVIEW} WHERE r.id = ? AND r.deleted_at IS NULL`, [id]);
  if (!row) return null;
  const summary = mapReview(row);
  const runs = await s.driver.select<{ id: string; number: number; created_at: number; methodology: string }>(
    "SELECT id, number, created_at, methodology FROM preflight_runs WHERE review_id = ? AND deleted_at IS NULL ORDER BY number DESC",
    [id],
  );
  const chosen = runId ? runs.find((r) => r.id === runId) : runs[0];
  let run: RunInfo | null = null;
  let findings: Finding[] = [];
  if (chosen) {
    const [full] = await s.driver.select<{ inputs: string; analyses: string; limitations: string }>(
      "SELECT inputs, analyses, limitations FROM preflight_runs WHERE id = ?",
      [chosen.id],
    );
    const analyses = parseJson<{ ran?: RunInfo["analyses"]; criteria?: Criterion[]; opening?: string }>(full?.analyses ?? null, {});
    run = {
      id: chosen.id,
      number: chosen.number,
      methodology: chosen.methodology,
      inputs: parseJson(full?.inputs ?? null, {} as RunInfo["inputs"]),
      analyses: analyses.ran ?? [],
      criteria: analyses.criteria ?? [],
      opening: analyses.opening ?? "",
      limitations: parseJson(full?.limitations ?? null, [] as string[]),
      createdAt: chosen.created_at,
    };
    const rows = await s.driver.select<FindingRow>(
      `SELECT id, run_id, analysis, rule, kind, field, title, evidence, why, action, reference, suggestion, source, state, note, created_at
       FROM preflight_findings WHERE run_id = ? AND deleted_at IS NULL`,
      [chosen.id],
    );
    findings = sortFindings(rows.map(mapFinding));
  }
  return {
    ...summary,
    runs: runs.map((r) => ({ id: r.id, number: r.number, createdAt: r.created_at, methodology: r.methodology })),
    run,
    findings,
    covers: await listCovers(s, id),
  };
}

// ─── Starting and running ───────────────────────────────────────────────────

/** Opens the review of a subject for a platform, reusing the existing one. */
export async function startReview(
  s: Session,
  input: { subjectType: SubjectType; subjectId: string; platform: Platform; format?: string },
): Promise<string> {
  if (!PLATFORMS.includes(input.platform)) throw new ValidationError("Escolha YouTube, TikTok ou Instagram.");
  const title = await subjectTitle(s, input.subjectType, input.subjectId);
  const [existing] = await s.driver.select<{ id: string }>(
    `SELECT id FROM preflight_reviews WHERE subject_type = ? AND subject_id = ? AND platform = ? AND deleted_at IS NULL
     ORDER BY updated_at DESC LIMIT 1`,
    [input.subjectType, input.subjectId, input.platform],
  );
  if (existing) return existing.id;
  const now = s.now();
  const id = uuidv7(now);
  await s.driver.batch([
    {
      sql: `INSERT INTO preflight_reviews (id, subject_type, subject_id, platform, format, title, created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [id, input.subjectType, input.subjectId, input.platform, (input.format ?? "").slice(0, 30), title, now, now, s.deviceId],
    },
  ]);
  return id;
}

async function subjectTitle(s: Session, type: SubjectType, id: string): Promise<string> {
  if (type === "content") {
    const c = await getContent(s, id);
    if (!c) throw new ValidationError("Este conteúdo não existe mais.");
    return c.title;
  }
  const i = await getIdea(s, id);
  if (!i) throw new ValidationError("Esta ideia não existe mais.");
  return i.title;
}

async function reviewRow(s: Session, id: string) {
  const [r] = await s.driver.select<{ id: string; subject_type: SubjectType; subject_id: string; platform: Platform; format: string; approved_at: number | null }>(
    "SELECT id, subject_type, subject_id, platform, format, approved_at FROM preflight_reviews WHERE id = ? AND deleted_at IS NULL",
    [id],
  );
  if (!r) throw new ValidationError("Esta revisão não existe mais.");
  return r;
}

/** The materials as they are now, plus what the profile says about the creator. */
export async function gatherInputs(s: Session, reviewId: string): Promise<PreflightInputs> {
  const r = await reviewRow(s, reviewId);
  const profile = await getProfile(s);
  const base = {
    subjectType: r.subject_type,
    platform: r.platform,
    profile: {
      mainNiche: profile.mainNiche,
      secondaryNiches: profile.secondaryNiches,
      audience: profile.audience,
      avoidTopics: profile.avoidTopics,
      language: profile.language,
    },
  };
  if (r.subject_type === "content") {
    const c = await getContent(s, r.subject_id);
    if (!c) throw new ValidationError("O conteúdo desta revisão foi excluído. Restaure-o para avaliar de novo.");
    const format = r.format || c.platforms.find((p) => p.platform === r.platform)?.format || "";
    return { ...base, format, title: c.title, description: c.description, script: c.script, durationSeconds: c.durationSeconds };
  }
  const i = await getIdea(s, r.subject_id);
  if (!i) throw new ValidationError("A ideia desta revisão foi excluída. Restaure-a para avaliar de novo.");
  return { ...base, format: r.format, title: i.title, description: i.description, script: i.notes, durationSeconds: null };
}

const findingKey = (f: { analysis: string; rule: string; field: string; title: string }) => `${f.analysis}|${f.rule}|${f.field}|${f.title}`;

/**
 * Evaluates the review again with the chosen analyses. Decisions on findings
 * carry over: a dismissed finding stays dismissed; one marked applied or
 * resolved that still shows up is reopened with a note. A new evaluation
 * withdraws an earlier approval, because what was approved may have changed.
 */
export async function runReview(s: Session, reviewId: string, requested: AnalysisId[] = ["quality", "hook", "cover"]): Promise<string> {
  const inputs = await gatherInputs(s, reviewId);
  const covers = await listCovers(s, reviewId);
  const ran: RunInfo["analyses"] = [];
  const findings: FindingDraft[] = [];
  const criteria: Criterion[] = [];
  const limitations: string[] = [];
  let opening = "";

  for (const id of ANALYSES) {
    if (!requested.includes(id)) {
      ran.push({ id, ran: false, reason: "Não escolhida nesta avaliação." });
      continue;
    }
    if (id === "quality") {
      const r = runQuality(inputs);
      findings.push(...r.findings);
      criteria.push(...r.criteria);
      limitations.push(...r.limitations);
      ran.push({ id, ran: true });
    } else if (id === "hook") {
      const r = runHook(inputs);
      findings.push(...r.findings);
      criteria.push(...r.criteria);
      limitations.push(...r.limitations);
      opening = r.opening;
      ran.push(inputs.script.trim() ? { id, ran: true } : { id, ran: false, reason: "Sem roteiro." });
    } else if (id === "cover") {
      const r = runCover(covers, inputs.platform, inputs.format);
      findings.push(...r.findings);
      criteria.push(...r.criteria);
      limitations.push(...r.limitations);
      ran.push(covers.length ? { id, ran: true } : { id, ran: false, reason: "Nenhuma capa adicionada." });
    } else {
      ran.push({ id, ran: false, reason: "A simulação de personas roda separadamente, com uma IA conectada." });
    }
  }

  const previous = await s.driver.select<{ analysis: string; rule: string; field: string; title: string; state: FindingState; note: string }>(
    `SELECT analysis, rule, field, title, state, note FROM preflight_findings
     WHERE run_id = (SELECT id FROM preflight_runs WHERE review_id = ? AND deleted_at IS NULL ORDER BY number DESC LIMIT 1)
       AND deleted_at IS NULL`,
    [reviewId],
  );
  const before = new Map(previous.map((p) => [findingKey(p), p]));
  const [{ n } = { n: 0 }] = await s.driver.select<{ n: number }>(
    "SELECT COALESCE(MAX(number), 0) AS n FROM preflight_runs WHERE review_id = ?",
    [reviewId],
  );

  const now = s.now();
  const runId = uuidv7(now);
  const storedInputs = { ...inputs, covers: covers.map(({ id, label, width, height, bytes }) => ({ id, label, width, height, bytes })) };
  const statements: Statement[] = [
    {
      sql: `INSERT INTO preflight_runs (id, review_id, number, methodology, inputs, analyses, limitations, created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        runId,
        reviewId,
        n + 1,
        METHODOLOGY,
        JSON.stringify(storedInputs),
        JSON.stringify({ ran, criteria, opening }),
        JSON.stringify([...new Set(limitations)]),
        now,
        now,
        s.deviceId,
      ],
    },
  ];
  for (const f of findings) {
    const prior = before.get(findingKey(f));
    let state: FindingState = "open";
    let note = "";
    if (prior?.state === "dismissed") {
      state = "dismissed";
      note = prior.note;
    } else if (prior && (prior.state === "applied" || prior.state === "resolved")) {
      note = "Apareceu de novo nesta avaliação.";
    }
    statements.push(findingInsert(s, reviewId, runId, f, state, note, now));
  }
  statements.push({
    sql: `UPDATE preflight_reviews SET approved_at = NULL, approved_run_id = NULL, approval_note = '',
            updated_at = ?, version = version + 1, device_id = ? WHERE id = ?`,
    params: [now, s.deviceId, reviewId],
  });
  await s.driver.batch(statements);
  return runId;
}

function findingInsert(s: Session, reviewId: string, runId: string, f: FindingDraft, state: FindingState, note: string, now: number): Statement {
  return {
    sql: `INSERT INTO preflight_findings (id, review_id, run_id, analysis, rule, kind, field, title, evidence, why, action,
            reference, suggestion, source, state, note, created_at, updated_at, device_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      uuidv7(now),
      reviewId,
      runId,
      f.analysis,
      f.rule,
      f.kind,
      f.field,
      f.title.slice(0, 200),
      f.evidence.slice(0, 4000),
      f.why.slice(0, 2000),
      f.action.slice(0, 2000),
      (f.reference ?? "").slice(0, 500),
      f.suggestion?.slice(0, 100_000) ?? null,
      f.source ?? "rule",
      state,
      note,
      now,
      now,
      s.deviceId,
    ],
  };
}

/** Adds findings produced outside the rules (an AI the person connected) to the latest run. */
/**
 * Adds findings to the latest evaluation (used by AI suggestions). When
 * `ran` is given, that analysis is recorded as done in the run, with a note
 * saying how (e.g. which model simulated the personas).
 */
export async function addFindings(
  s: Session,
  reviewId: string,
  drafts: FindingDraft[],
  ran?: { analysis: AnalysisId; reason: string },
): Promise<void> {
  const [run] = await s.driver.select<{ id: string; analyses: string }>(
    "SELECT id, analyses FROM preflight_runs WHERE review_id = ? AND deleted_at IS NULL ORDER BY number DESC LIMIT 1",
    [reviewId],
  );
  if (!run) throw new ValidationError("Avalie o conteúdo uma vez antes.");
  const now = s.now();
  const statements: Statement[] = drafts.map((d) => findingInsert(s, reviewId, run.id, d, "open", "", now));
  if (ran) {
    const analyses = parseJson<{ ran?: RunInfo["analyses"] }>(run.analyses, {});
    const list = (analyses.ran ?? []).filter((a) => a.id !== ran.analysis);
    list.push({ id: ran.analysis, ran: true, reason: ran.reason });
    statements.push({
      sql: "UPDATE preflight_runs SET analyses = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
      params: [JSON.stringify({ ...analyses, ran: ANALYSES.map((id) => list.find((a) => a.id === id)).filter(Boolean) }), now, s.deviceId, run.id],
    });
  }
  statements.push({ sql: "UPDATE preflight_reviews SET updated_at = ?, version = version + 1, device_id = ? WHERE id = ?", params: [now, s.deviceId, reviewId] });
  await s.driver.batch(statements);
}

// ─── Acting on findings ─────────────────────────────────────────────────────

export async function setFindingState(s: Session, findingId: string, state: FindingState, note = ""): Promise<void> {
  if (!["open", "applied", "dismissed", "resolved"].includes(state)) throw new ValidationError("Estado inválido.");
  const now = s.now();
  const res = await s.driver.batch([
    {
      sql: `UPDATE preflight_findings SET state = ?, note = ?, updated_at = ?, version = version + 1, device_id = ?
            WHERE id = ? AND deleted_at IS NULL`,
      params: [state, note.slice(0, 1000), now, s.deviceId, findingId],
    },
    {
      sql: `UPDATE preflight_reviews SET updated_at = ?, version = version + 1, device_id = ?
            WHERE id = (SELECT review_id FROM preflight_findings WHERE id = ?)`,
      params: [now, s.deviceId, findingId],
    },
  ]);
  if (res.rowsAffected === 0) throw new ValidationError("Este achado não existe mais.");
}

/**
 * Writes the (possibly edited) suggestion into the field it is about, on the
 * subject itself, then marks the finding applied. Only text fields; never files.
 */
export async function applySuggestion(s: Session, findingId: string, text: string): Promise<void> {
  const [f] = await s.driver.select<{ field: FindingField; review_id: string }>(
    "SELECT field, review_id FROM preflight_findings WHERE id = ? AND deleted_at IS NULL",
    [findingId],
  );
  if (!f) throw new ValidationError("Este achado não existe mais.");
  if (f.field !== "title" && f.field !== "description" && f.field !== "script") {
    throw new ValidationError("Este achado não tem um texto para aplicar.");
  }
  const r = await reviewRow(s, f.review_id);
  if (r.subject_type === "content") {
    await updateContent(s, r.subject_id, { [f.field]: text });
  } else {
    await updateIdea(s, r.subject_id, f.field === "script" ? { notes: text } : { [f.field]: text });
  }
  await setFindingState(s, findingId, "applied");
}

// ─── Approval ───────────────────────────────────────────────────────────────

export class OpenIssuesError extends ValidationError {
  constructor(readonly count: number) {
    super(count === 1 ? "Há 1 problema objetivo aberto." : `Há ${count} problemas objetivos abertos.`);
  }
}

/**
 * The person approves the review: the content may go on to the Publisher.
 * Open objective issues need an explicit "approve anyway". Nothing is published.
 */
export async function approveReview(s: Session, reviewId: string, opts: { note?: string; acceptOpenIssues?: boolean } = {}): Promise<void> {
  await reviewRow(s, reviewId);
  const [run] = await s.driver.select<{ id: string }>(
    "SELECT id FROM preflight_runs WHERE review_id = ? AND deleted_at IS NULL ORDER BY number DESC LIMIT 1",
    [reviewId],
  );
  if (!run) throw new ValidationError("Avalie o conteúdo antes de aprovar.");
  const [{ n } = { n: 0 }] = await s.driver.select<{ n: number }>(
    "SELECT COUNT(*) AS n FROM preflight_findings WHERE run_id = ? AND deleted_at IS NULL AND state = 'open' AND kind = 'objective'",
    [run.id],
  );
  if (n > 0 && !opts.acceptOpenIssues) throw new OpenIssuesError(n);
  const now = s.now();
  const note = (opts.note ?? (n > 0 ? `Aprovado com ${n === 1 ? "1 problema objetivo aberto" : `${n} problemas objetivos abertos`}.` : "")).slice(0, 1000);
  await s.driver.batch([
    {
      sql: `UPDATE preflight_reviews SET approved_at = ?, approved_run_id = ?, approval_note = ?,
              updated_at = ?, version = version + 1, device_id = ? WHERE id = ?`,
      params: [now, run.id, note, now, s.deviceId, reviewId],
    },
  ]);
}

export async function revokeApproval(s: Session, reviewId: string): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: `UPDATE preflight_reviews SET approved_at = NULL, approved_run_id = NULL, approval_note = '',
              updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL`,
      params: [now, s.deviceId, reviewId],
    },
  ]);
}

/**
 * Whether a content item may be handed to the Publisher: only with an approved
 * review (plan §8). The Publisher module calls this before accepting anything.
 */
export async function approvedForPublishing(s: Session, contentId: string): Promise<boolean> {
  const [row] = await s.driver.select<{ n: number }>(
    `SELECT COUNT(*) AS n FROM preflight_reviews
     WHERE subject_type = 'content' AND subject_id = ? AND deleted_at IS NULL AND approved_at IS NOT NULL`,
    [contentId],
  );
  return (row?.n ?? 0) > 0;
}

export async function deleteReview(s: Session, reviewId: string): Promise<void> {
  await setReviewDeleted(s, reviewId, true);
}

export async function restoreReview(s: Session, reviewId: string): Promise<void> {
  await setReviewDeleted(s, reviewId, false);
}

async function setReviewDeleted(s: Session, reviewId: string, deleted: boolean) {
  const now = s.now();
  const res = await s.driver.batch([
    {
      sql: `UPDATE preflight_reviews SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ?
            WHERE id = ? AND (deleted_at IS NULL) = ?`,
      params: [deleted ? now : null, now, s.deviceId, reviewId, deleted ? 1 : 0],
    },
  ]);
  if (res.rowsAffected === 0) throw new ValidationError("Esta revisão não existe mais.");
}

// ─── Covers ─────────────────────────────────────────────────────────────────

interface CoverRow {
  id: string;
  label: string;
  file_name: string;
  width: number;
  height: number;
  bytes: number;
  preview: string;
  metrics: string;
  created_at: number;
}

export async function listCovers(s: Session, reviewId: string): Promise<Cover[]> {
  const rows = await s.driver.select<CoverRow>(
    `SELECT id, label, file_name, width, height, bytes, preview, metrics, created_at
     FROM preflight_covers WHERE review_id = ? AND deleted_at IS NULL ORDER BY created_at`,
    [reviewId],
  );
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    fileName: r.file_name,
    width: r.width,
    height: r.height,
    bytes: r.bytes,
    preview: r.preview,
    metrics: parseJson(r.metrics, { luma: 0, contrast: 0, range: 0, edges: 0, colorfulness: 0 }),
    createdAt: r.created_at,
  }));
}

export const MAX_COVERS = 6;
/** The stored preview is a reduced JPEG, never the original file. */
export const MAX_PREVIEW_CHARS = 400_000;

export interface NewCover {
  fileName: string;
  width: number;
  height: number;
  bytes: number;
  preview: string;
  metrics: CoverMetrics;
}

export async function addCover(s: Session, reviewId: string, c: NewCover): Promise<string> {
  await reviewRow(s, reviewId);
  if (!Number.isInteger(c.width) || !Number.isInteger(c.height) || c.width <= 0 || c.height <= 0) {
    throw new ValidationError("Não foi possível ler as dimensões da imagem.");
  }
  if (!c.preview.startsWith("data:image/") || c.preview.length > MAX_PREVIEW_CHARS) {
    throw new ValidationError("A prévia da capa é inválida.");
  }
  const existing = await listCovers(s, reviewId);
  if (existing.length >= MAX_COVERS) throw new ValidationError(`Compare até ${MAX_COVERS} versões de capa por revisão.`);
  const used = new Set(existing.map((e) => e.label));
  const label = [..."ABCDEFGHIJ"].map((l) => `Versão ${l}`).find((l) => !used.has(l)) ?? `Versão ${existing.length + 1}`;
  const now = s.now();
  const id = uuidv7(now);
  const params: SqlValue[] = [
    id,
    reviewId,
    label,
    c.fileName.slice(0, 200),
    c.width,
    c.height,
    Math.max(0, Math.round(c.bytes)),
    c.preview,
    JSON.stringify(c.metrics),
    now,
    now,
    s.deviceId,
  ];
  await s.driver.batch([
    {
      sql: `INSERT INTO preflight_covers (id, review_id, label, file_name, width, height, bytes, preview, metrics, created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params,
    },
  ]);
  return id;
}

export async function removeCover(s: Session, coverId: string): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE preflight_covers SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL",
      params: [now, now, s.deviceId, coverId],
    },
  ]);
}

export async function restoreCover(s: Session, coverId: string): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE preflight_covers SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
      params: [now, s.deviceId, coverId],
    },
  ]);
}
