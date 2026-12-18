import { uuidv7 } from "@/lib/ids";
import { addDaysTo, daysBetween } from "@/lib/period";
import { zonedDate } from "@/lib/zoned";
import type { SqlValue, Statement } from "../db/types";
import { ValidationError, type Session } from "../session";
import { PLATFORM_LABEL, PLATFORMS, type Platform } from "./content";

/**
 * Creator Experiments (docs/adr/0009). A hypothesis tested with one change
 * between a control and a variant, metrics chosen before it starts and results
 * typed by the creator. The reading is careful on purpose: it never claims a
 * cause from one pair of posts, never fills a missing number and leaves the
 * verdict to the creator.
 */

export const VARIABLES = ["hook", "title", "thumbnail", "duration", "format", "time", "other"] as const;
export type Variable = (typeof VARIABLES)[number];

export const VARIABLE_LABEL: Record<Variable, string> = {
  hook: "Gancho",
  title: "Título",
  thumbnail: "Capa",
  duration: "Duração",
  format: "Formato",
  time: "Horário de publicação",
  other: "Outra coisa",
};

export const EXPERIMENT_STATUSES = ["planned", "running", "concluded", "cancelled"] as const;
export type ExperimentStatus = (typeof EXPERIMENT_STATUSES)[number];

export const EXPERIMENT_STATUS_LABEL: Record<ExperimentStatus, string> = {
  planned: "Planejado",
  running: "Em andamento",
  concluded: "Concluído",
  cancelled: "Cancelado",
};

export const VERDICTS = ["supported", "not_supported", "inconclusive"] as const;
export type Verdict = (typeof VERDICTS)[number];

export const VERDICT_LABEL: Record<Verdict, string> = {
  supported: "A hipótese se sustentou",
  not_supported: "A hipótese não se sustentou",
  inconclusive: "Inconclusivo",
};

/** Common metrics, offered as shortcuts; any name can be typed. */
export const SUGGESTED_METRICS = [
  "Visualizações",
  "Retenção média (%)",
  "CTR da capa (%)",
  "Tempo médio assistido (s)",
  "Curtidas",
  "Comentários",
  "Compartilhamentos",
  "Salvamentos",
  "Novos seguidores",
];

export const ARMS = ["control", "variant"] as const;
export type Arm = (typeof ARMS)[number];
export const ARM_LABEL: Record<Arm, string> = { control: "Controle", variant: "Variante" };

/** Below this relative difference a single pair says nothing. */
export const SMALL_DIFFERENCE = 0.1;
export const MAX_METRICS = 6;
export const MAX_EXPERIMENT_TEXT = 4000;

export interface ExperimentResult {
  id: string;
  arm: Arm;
  metric: string;
  value: number;
  observedOn: string;
  note: string;
  createdAt: number;
}

export interface ArmContent {
  id: string;
  title: string;
  /** Publication day in the viewer's zone, when published. */
  publishedOn: string | null;
  deleted: boolean;
}

export interface Experiment {
  id: string;
  title: string;
  hypothesis: string;
  variable: Variable;
  variableNote: string;
  otherChanges: Variable[];
  platform: Platform | null;
  control: ArmContent | null;
  variant: ArmContent | null;
  controlNote: string;
  variantNote: string;
  metrics: string[];
  successCriteria: string;
  windowDays: number;
  startsOn: string | null;
  context: string;
  status: ExperimentStatus;
  verdict: Verdict | null;
  conclusion: string;
  results: ExperimentResult[];
  createdAt: number;
  updatedAt: number;
}

interface ExperimentRow {
  id: string;
  title: string;
  hypothesis: string;
  variable: Variable;
  variable_note: string;
  other_changes: string;
  platform: Platform | null;
  control_content_id: string | null;
  variant_content_id: string | null;
  control_note: string;
  variant_note: string;
  metrics: string;
  success_criteria: string;
  window_days: number;
  starts_on: string | null;
  context: string;
  status: ExperimentStatus;
  verdict: Verdict | null;
  conclusion: string;
  created_at: number;
  updated_at: number;
  c_title: string | null;
  c_published: number | null;
  c_deleted: number | null;
  v_title: string | null;
  v_published: number | null;
  v_deleted: number | null;
}

const SELECT = `
  SELECT e.*, c.title AS c_title, c.published_at AS c_published, c.deleted_at AS c_deleted,
         v.title AS v_title, v.published_at AS v_published, v.deleted_at AS v_deleted
  FROM experiments e
  LEFT JOIN content_items c ON c.id = e.control_content_id
  LEFT JOIN content_items v ON v.id = e.variant_content_id`;

function jsonList<T extends string>(raw: string, allowed?: readonly T[]): T[] {
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.filter((x): x is T => typeof x === "string" && (!allowed || allowed.includes(x as T)));
  } catch {
    return [];
  }
}

function armOf(id: string | null, title: string | null, published: number | null, deleted: number | null, tz: string): ArmContent | null {
  if (!id || title === null) return null;
  return { id, title, publishedOn: published != null ? zonedDate(published, tz) : null, deleted: deleted != null };
}

function mapExperiment(r: ExperimentRow, results: ExperimentResult[], tz: string): Experiment {
  return {
    id: r.id,
    title: r.title,
    hypothesis: r.hypothesis,
    variable: r.variable,
    variableNote: r.variable_note,
    otherChanges: jsonList(r.other_changes, VARIABLES),
    platform: r.platform,
    control: armOf(r.control_content_id, r.c_title, r.c_published, r.c_deleted, tz),
    variant: armOf(r.variant_content_id, r.v_title, r.v_published, r.v_deleted, tz),
    controlNote: r.control_note,
    variantNote: r.variant_note,
    metrics: jsonList(r.metrics),
    successCriteria: r.success_criteria,
    windowDays: r.window_days,
    startsOn: r.starts_on,
    context: r.context,
    status: r.status,
    verdict: r.verdict,
    conclusion: r.conclusion,
    results,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

async function resultsFor(s: Session, ids: string[]): Promise<Map<string, ExperimentResult[]>> {
  const out = new Map<string, ExperimentResult[]>();
  if (!ids.length) return out;
  const rows = await s.driver.select<{
    id: string;
    experiment_id: string;
    arm: Arm;
    metric: string;
    value: number;
    observed_on: string;
    note: string;
    created_at: number;
  }>(
    `SELECT id, experiment_id, arm, metric, value, observed_on, note, created_at FROM experiment_results
     WHERE deleted_at IS NULL AND experiment_id IN (${ids.map(() => "?").join(", ")})
     ORDER BY observed_on, created_at`,
    ids,
  );
  for (const r of rows) {
    const list = out.get(r.experiment_id) ?? [];
    list.push({ id: r.id, arm: r.arm, metric: r.metric, value: r.value, observedOn: r.observed_on, note: r.note, createdAt: r.created_at });
    out.set(r.experiment_id, list);
  }
  return out;
}

// ─── Queries ────────────────────────────────────────────────────────────────

export async function listExperiments(s: Session): Promise<Experiment[]> {
  const rows = await s.driver.select<ExperimentRow>(`${SELECT} WHERE e.deleted_at IS NULL ORDER BY e.updated_at DESC`);
  const results = await resultsFor(
    s,
    rows.map((r) => r.id),
  );
  const tz = s.tz();
  return rows.map((r) => mapExperiment(r, results.get(r.id) ?? [], tz));
}

export async function getExperiment(s: Session, id: string): Promise<Experiment | null> {
  const [row] = await s.driver.select<ExperimentRow>(`${SELECT} WHERE e.id = ? AND e.deleted_at IS NULL`, [id]);
  if (!row) return null;
  const results = await resultsFor(s, [id]);
  return mapExperiment(row, results.get(id) ?? [], s.tz());
}

/** Experiments a card takes part in, for the card's own panel. */
export async function experimentsFor(s: Session, contentId: string): Promise<{ id: string; title: string; arm: Arm; status: ExperimentStatus }[]> {
  const rows = await s.driver.select<{ id: string; title: string; status: ExperimentStatus; control_content_id: string | null }>(
    `SELECT id, title, status, control_content_id FROM experiments
     WHERE deleted_at IS NULL AND (control_content_id = ? OR variant_content_id = ?) ORDER BY updated_at DESC`,
    [contentId, contentId],
  );
  return rows.map((r) => ({ id: r.id, title: r.title, status: r.status, arm: r.control_content_id === contentId ? "control" : "variant" }));
}

// ─── Commands ───────────────────────────────────────────────────────────────

export interface ExperimentInput {
  title?: string;
  hypothesis?: string;
  variable?: Variable;
  variableNote?: string;
  otherChanges?: Variable[];
  platform?: Platform | null;
  controlContentId?: string | null;
  variantContentId?: string | null;
  controlNote?: string;
  variantNote?: string;
  metrics?: string[];
  successCriteria?: string;
  windowDays?: number;
  startsOn?: string | null;
  context?: string;
}

/** Fields that define the test. Once it starts they stay as decided. */
const DESIGN: (keyof ExperimentInput)[] = ["hypothesis", "variable", "otherChanges", "metrics", "successCriteria"];

function text(value: string, label: string): string {
  const t = value.trim();
  if (t.length > MAX_EXPERIMENT_TEXT) throw new ValidationError(`${label}: use até ${MAX_EXPERIMENT_TEXT} caracteres.`);
  return t;
}

export function cleanMetrics(list: string[]): string[] {
  const seen = new Map<string, string>();
  for (const raw of list) {
    const m = raw.replace(/\s+/g, " ").trim().slice(0, 60);
    if (m && !seen.has(m.toLocaleLowerCase())) seen.set(m.toLocaleLowerCase(), m);
  }
  if (seen.size > MAX_METRICS) throw new ValidationError(`Escolha até ${MAX_METRICS} métricas: medir tudo dilui a conclusão.`);
  return [...seen.values()];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

async function assertContent(s: Session, id: string | null | undefined): Promise<void> {
  if (!id) return;
  const rows = await s.driver.select<{ id: string }>("SELECT id FROM content_items WHERE id = ? AND deleted_at IS NULL", [id]);
  if (!rows.length) throw new ValidationError("Esse conteúdo não existe mais.");
}

async function columns(s: Session, input: ExperimentInput, current: { variable: Variable; control: string | null; variant: string | null }): Promise<Record<string, SqlValue>> {
  const out: Record<string, SqlValue> = {};
  if (input.title !== undefined) {
    const t = input.title.replace(/\s+/g, " ").trim();
    if (!t) throw new ValidationError("Dê um nome ao experimento.");
    if (t.length > 160) throw new ValidationError("Use um nome com até 160 caracteres.");
    out.title = t;
  }
  if (input.hypothesis !== undefined) out.hypothesis = text(input.hypothesis, "Hipótese");
  if (input.variable !== undefined) {
    if (!VARIABLES.includes(input.variable)) throw new ValidationError("Variável inválida.");
    out.variable = input.variable;
  }
  if (input.variableNote !== undefined) out.variable_note = text(input.variableNote, "O que muda");
  if (input.otherChanges !== undefined) {
    const main = input.variable ?? current.variable;
    const list = [...new Set(input.otherChanges)].filter((v) => VARIABLES.includes(v) && v !== main);
    out.other_changes = JSON.stringify(list);
  }
  if (input.platform !== undefined) {
    if (input.platform !== null && !PLATFORMS.includes(input.platform)) throw new ValidationError("Plataforma inválida.");
    out.platform = input.platform;
  }
  const control = input.controlContentId !== undefined ? input.controlContentId : current.control;
  const variant = input.variantContentId !== undefined ? input.variantContentId : current.variant;
  if (control && control === variant) throw new ValidationError("Controle e variante precisam ser conteúdos diferentes.");
  if (input.controlContentId !== undefined) {
    await assertContent(s, input.controlContentId);
    out.control_content_id = input.controlContentId;
  }
  if (input.variantContentId !== undefined) {
    await assertContent(s, input.variantContentId);
    out.variant_content_id = input.variantContentId;
  }
  if (input.controlNote !== undefined) out.control_note = text(input.controlNote, "Controle");
  if (input.variantNote !== undefined) out.variant_note = text(input.variantNote, "Variante");
  if (input.metrics !== undefined) out.metrics = JSON.stringify(cleanMetrics(input.metrics));
  if (input.successCriteria !== undefined) out.success_criteria = text(input.successCriteria, "Critério de sucesso");
  if (input.windowDays !== undefined) {
    if (!Number.isInteger(input.windowDays) || input.windowDays < 1 || input.windowDays > 365) {
      throw new ValidationError("A janela vai de 1 a 365 dias.");
    }
    out.window_days = input.windowDays;
  }
  if (input.startsOn !== undefined) {
    if (input.startsOn !== null && !DAY.test(input.startsOn)) throw new ValidationError("Data de início inválida.");
    out.starts_on = input.startsOn;
  }
  if (input.context !== undefined) out.context = text(input.context, "Contexto");
  return out;
}

export async function createExperiment(s: Session, input: ExperimentInput & { title: string; variable: Variable }): Promise<string> {
  const cols = await columns(s, input, { variable: input.variable, control: null, variant: null });
  const now = s.now();
  const id = uuidv7(now);
  const keys = Object.keys(cols);
  await s.driver.batch([
    {
      sql: `INSERT INTO experiments (id, ${keys.join(", ")}, created_at, updated_at, device_id)
            VALUES (?, ${keys.map(() => "?").join(", ")}, ?, ?, ?)`,
      params: [id, ...keys.map((k) => cols[k]!), now, now, s.deviceId],
    },
  ]);
  return id;
}

async function rowOf(s: Session, id: string) {
  const [row] = await s.driver.select<{
    status: ExperimentStatus;
    variable: Variable;
    control_content_id: string | null;
    variant_content_id: string | null;
    starts_on: string | null;
    metrics: string;
  }>("SELECT status, variable, control_content_id, variant_content_id, starts_on, metrics FROM experiments WHERE id = ? AND deleted_at IS NULL", [id]);
  if (!row) throw new ValidationError("Este experimento não existe mais.");
  return row;
}

function update(s: Session, id: string, cols: Record<string, SqlValue>, now: number): Statement {
  const keys = Object.keys(cols);
  return {
    sql: `UPDATE experiments SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ?, version = version + 1, device_id = ?
          WHERE id = ? AND deleted_at IS NULL`,
    params: [...keys.map((k) => cols[k]!), now, s.deviceId, id],
  };
}

export async function updateExperiment(s: Session, id: string, patch: ExperimentInput): Promise<void> {
  const row = await rowOf(s, id);
  if (row.status !== "planned" && DESIGN.some((k) => patch[k] !== undefined)) {
    throw new ValidationError("Hipótese, variável, métricas e critério ficam como foram decididos quando o teste começou. Para mudar, crie outro experimento.");
  }
  const cols = await columns(s, patch, { variable: row.variable, control: row.control_content_id, variant: row.variant_content_id });
  if (!Object.keys(cols).length) return;
  await s.driver.batch([update(s, id, cols, s.now())]);
}

/** Starts the test: from now on its design is frozen. */
export async function startExperiment(s: Session, id: string, startsOn?: string): Promise<void> {
  const row = await rowOf(s, id);
  if (row.status !== "planned") throw new ValidationError("Só um experimento planejado pode começar.");
  if (!jsonList(row.metrics).length) throw new ValidationError("Escolha ao menos uma métrica antes de começar.");
  const day = startsOn ?? row.starts_on ?? zonedDate(s.now(), s.tz());
  if (!DAY.test(day)) throw new ValidationError("Data de início inválida.");
  await s.driver.batch([update(s, id, { status: "running", starts_on: day }, s.now())]);
}

/** Back to planning, only while nothing was measured. */
export async function reopenPlanning(s: Session, id: string): Promise<void> {
  const row = await rowOf(s, id);
  if (row.status !== "running") throw new ValidationError("Só um experimento em andamento volta ao planejamento.");
  const [n] = await s.driver.select<{ n: number }>("SELECT COUNT(*) AS n FROM experiment_results WHERE experiment_id = ? AND deleted_at IS NULL", [id]);
  if ((n?.n ?? 0) > 0) throw new ValidationError("Já há resultados registrados: o teste não volta ao planejamento.");
  await s.driver.batch([update(s, id, { status: "planned" }, s.now())]);
}

export async function concludeExperiment(s: Session, id: string, verdict: Verdict, conclusion: string): Promise<void> {
  const row = await rowOf(s, id);
  if (row.status !== "running" && row.status !== "concluded") throw new ValidationError("Só um experimento em andamento pode ser concluído.");
  if (!VERDICTS.includes(verdict)) throw new ValidationError("Escolha uma conclusão.");
  await s.driver.batch([update(s, id, { status: "concluded", verdict, conclusion: text(conclusion, "Conclusão") }, s.now())]);
}

/** Reopens a concluded test to add results; the earlier verdict is cleared. */
export async function reopenExperiment(s: Session, id: string): Promise<void> {
  const row = await rowOf(s, id);
  if (row.status !== "concluded" && row.status !== "cancelled") throw new ValidationError("Este experimento já está aberto.");
  await s.driver.batch([update(s, id, { status: row.starts_on ? "running" : "planned", verdict: null }, s.now())]);
}

export async function cancelExperiment(s: Session, id: string): Promise<void> {
  const row = await rowOf(s, id);
  if (row.status === "cancelled") return;
  await s.driver.batch([update(s, id, { status: "cancelled", verdict: null }, s.now())]);
}

export async function deleteExperiment(s: Session, id: string): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE experiments SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL",
      params: [now, now, s.deviceId, id],
    },
  ]);
}

export async function restoreExperiment(s: Session, id: string): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE experiments SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
      params: [now, s.deviceId, id],
    },
  ]);
}

export interface NewResult {
  arm: Arm;
  metric: string;
  value: number;
  observedOn: string;
  note?: string;
}

export async function addResult(s: Session, experimentId: string, r: NewResult): Promise<string> {
  const row = await rowOf(s, experimentId);
  if (row.status !== "running") throw new ValidationError("Resultados entram com o experimento em andamento.");
  if (!ARMS.includes(r.arm)) throw new ValidationError("Lado inválido.");
  const metrics = jsonList(row.metrics);
  const metric = metrics.find((m) => m.toLocaleLowerCase() === r.metric.trim().toLocaleLowerCase());
  if (!metric) throw new ValidationError("Essa métrica não foi escolhida para este experimento.");
  if (!Number.isFinite(r.value)) throw new ValidationError("Digite um número.");
  if (r.value < 0) throw new ValidationError("O valor não pode ser negativo.");
  if (!DAY.test(r.observedOn)) throw new ValidationError("Data inválida.");
  if (r.observedOn > zonedDate(s.now(), s.tz())) throw new ValidationError("A data da medição não pode estar no futuro.");
  const now = s.now();
  const id = uuidv7(now);
  await s.driver.batch([
    {
      sql: `INSERT INTO experiment_results (id, experiment_id, arm, metric, value, observed_on, note, created_at, updated_at, device_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [id, experimentId, r.arm, metric, r.value, r.observedOn, text(r.note ?? "", "Nota").slice(0, 500), now, now, s.deviceId],
    },
    { sql: "UPDATE experiments SET updated_at = ?, version = version + 1, device_id = ? WHERE id = ?", params: [now, s.deviceId, experimentId] },
  ]);
  return id;
}

export async function removeResult(s: Session, resultId: string): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE experiment_results SET deleted_at = ?, updated_at = ?, version = version + 1, device_id = ? WHERE id = ? AND deleted_at IS NULL",
      params: [now, now, s.deviceId, resultId],
    },
  ]);
}

export async function restoreResult(s: Session, resultId: string): Promise<void> {
  const now = s.now();
  await s.driver.batch([
    {
      sql: "UPDATE experiment_results SET deleted_at = NULL, updated_at = ?, version = version + 1, device_id = ? WHERE id = ?",
      params: [now, s.deviceId, resultId],
    },
  ]);
}

// ─── Reading the results ────────────────────────────────────────────────────

export interface MetricReading {
  metric: string;
  control: ExperimentResult | null;
  variant: ExperimentResult | null;
  /** (variant − control) / control; null when it cannot be computed. */
  relative: number | null;
}

export interface ReadingNote {
  kind: "confounded" | "window_open" | "missing" | "small" | "zero_base" | "age_mismatch" | "single_pair" | "no_start";
  text: string;
}

export interface ExperimentReading {
  metrics: MetricReading[];
  notes: ReadingNote[];
  /** Whether the data allow attributing a difference to the variable at all. */
  attributable: boolean;
  windowEndsOn: string | null;
}

const pct = (x: number) => `${(x * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const dayLabel = (day: string) => day.split("-").reverse().join("/");

/** Latest measurement of each metric on each side, and what they can and cannot say. */
export function readExperiment(e: Experiment, today: string): ExperimentReading {
  const latest = (arm: Arm, metric: string) =>
    e.results
      .filter((r) => r.arm === arm && r.metric === metric)
      .reduce<ExperimentResult | null>((a, b) => (!a || b.observedOn > a.observedOn || (b.observedOn === a.observedOn && b.createdAt > a.createdAt) ? b : a), null);

  const metrics: MetricReading[] = e.metrics.map((m) => {
    const control = latest("control", m);
    const variant = latest("variant", m);
    const relative = control && variant && control.value > 0 ? (variant.value - control.value) / control.value : null;
    return { metric: m, control, variant, relative };
  });

  const notes: ReadingNote[] = [];
  let attributable = true;

  if (e.otherChanges.length) {
    attributable = false;
    notes.push({
      kind: "confounded",
      text: `Além de ${VARIABLE_LABEL[e.variable].toLowerCase()}, também mudou: ${e.otherChanges.map((v) => VARIABLE_LABEL[v].toLowerCase()).join(", ")}. Com mais de uma mudança, não dá para atribuir a diferença a uma delas.`,
    });
  }

  const windowEndsOn = e.startsOn ? addDaysTo(e.startsOn, e.windowDays) : null;
  if (!e.startsOn) {
    notes.push({ kind: "no_start", text: "O experimento ainda não começou." });
  } else if (windowEndsOn && today < windowEndsOn) {
    notes.push({
      kind: "window_open",
      text: `A janela de ${e.windowDays} ${e.windowDays === 1 ? "dia" : "dias"} termina em ${dayLabel(windowEndsOn)} (faltam ${daysBetween(today, windowEndsOn)}). Antes disso os números são parciais.`,
    });
  }

  for (const r of metrics) {
    if (!r.control || !r.variant) {
      const missing = [!r.control && "controle", !r.variant && "variante"].filter(Boolean).join(" e ");
      notes.push({ kind: "missing", text: `${r.metric}: falta o valor de ${missing}. Sem os dois lados não há comparação, e o IMUNIXX não estima o que falta.` });
    } else if (r.control.value === 0) {
      notes.push({ kind: "zero_base", text: `${r.metric}: o controle é zero, então a diferença relativa não existe. Compare os números absolutos.` });
    } else if (r.relative !== null && Math.abs(r.relative) < SMALL_DIFFERENCE) {
      notes.push({
        kind: "small",
        text: `${r.metric}: diferença de ${pct(r.relative)}. Abaixo de ${pct(SMALL_DIFFERENCE)}, com um conteúdo de cada lado, é pequena demais para separar de uma variação comum.`,
      });
    }
  }

  // Same age since publication? A post measured later had more time to grow.
  if (e.control?.publishedOn && e.variant?.publishedOn) {
    for (const r of metrics) {
      if (!r.control || !r.variant) continue;
      const a = daysBetween(e.control.publishedOn, r.control.observedOn);
      const b = daysBetween(e.variant.publishedOn, r.variant.observedOn);
      if (Math.abs(a - b) > Math.max(1, 0.2 * Math.max(a, b))) {
        notes.push({
          kind: "age_mismatch",
          text: `${r.metric}: o controle foi medido com ${a} ${a === 1 ? "dia" : "dias"} de publicado e a variante com ${b}. Meça os dois com a mesma idade para comparar.`,
        });
        break;
      }
    }
  }

  notes.push({
    kind: "single_pair",
    text: "Um par de conteúdos mostra uma direção, não uma prova: o tema, o dia e o algoritmo também variam. Repita o teste para confirmar.",
  });
  return { metrics, notes, attributable, windowEndsOn };
}

/** A metric that is itself a percentage: differences read in points, not in percent of percent. */
export function isPercentMetric(metric: string): boolean {
  return /%|percent|taxa|ctr|reten/i.test(metric);
}

/** "+13,5 p.p." for percentages, "+32,5%" otherwise; null when there is nothing to compare. */
export function differenceLabel(m: MetricReading): string | null {
  if (!m.control || !m.variant) return null;
  const sign = (x: number) => (x > 0 ? "+" : "");
  if (isPercentMetric(m.metric)) {
    const d = m.variant.value - m.control.value;
    return `${sign(d)}${d.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} p.p.`;
  }
  return m.relative !== null ? `${sign(m.relative)}${pct(m.relative)}` : null;
}

/** One line for lists: the main metric, as measured, without judging it. */
export function headline(reading: ExperimentReading): string | null {
  const first = reading.metrics.find((m) => m.control && m.variant);
  if (!first) return null;
  const fmtN = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  const diff = differenceLabel(first);
  return `${first.metric}: ${fmtN(first.control!.value)} → ${fmtN(first.variant!.value)}${diff ? ` (${diff})` : ""}`;
}

export function platformLabel(p: Platform | null): string {
  return p ? PLATFORM_LABEL[p] : "Várias plataformas";
}
