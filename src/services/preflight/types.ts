import type { Platform } from "../repos/content";

/**
 * Version of the criteria. Stored with every run so an old report is read with
 * the rules it was made with (plan §7). Bump when a rule, limit or weight changes
 * and describe the change in docs/PREFLIGHT-METHODOLOGY.md.
 */
export const METHODOLOGY = "2026.12-1";

export const ANALYSES = ["quality", "hook", "cover", "persona"] as const;
export type AnalysisId = (typeof ANALYSES)[number];

export const ANALYSIS_LABEL: Record<AnalysisId, string> = {
  quality: "Publication Quality Lab",
  hook: "Hook & Retention Studio",
  cover: "Thumbnail & Cover Inspector",
  persona: "Audience Persona Simulator",
};

export const FINDING_KINDS = ["objective", "opportunity", "subjective"] as const;
export type FindingKind = (typeof FINDING_KINDS)[number];

export const KIND_LABEL: Record<FindingKind, string> = {
  objective: "Problema objetivo",
  opportunity: "Oportunidade de melhoria",
  subjective: "Sugestão subjetiva",
};

export const KIND_HINT: Record<FindingKind, string> = {
  objective: "Verificável por uma regra, um limite ou um campo obrigatório.",
  opportunity: "Melhoria plausível, com o motivo explicado.",
  subjective: "Questão de gosto ou estilo. Fique à vontade para dispensar.",
};

export type FindingField = "title" | "description" | "script" | "duration" | "cover" | "platform" | "";

export const FIELD_LABEL: Record<Exclude<FindingField, "">, string> = {
  title: "Título",
  description: "Descrição / legenda",
  script: "Roteiro",
  duration: "Duração",
  cover: "Capa",
  platform: "Plataforma",
};

/** A finding before it is stored. Every one carries its evidence and a way to act. */
export interface FindingDraft {
  analysis: AnalysisId;
  rule: string;
  kind: FindingKind;
  field: FindingField;
  title: string;
  evidence: string;
  why: string;
  action: string;
  reference?: string;
  /** Replacement text for `field`, offered to the person, never applied alone. */
  suggestion?: string;
  source?: "rule" | "ai";
}

/** One criterion of the methodology and what happened to it in this run. */
export interface Criterion {
  rule: string;
  analysis: AnalysisId;
  label: string;
  status: "pass" | "finding" | "not_evaluated";
  /** Why it could not be evaluated. */
  reason?: string;
}

/** The materials one run reads, frozen with the run. */
export interface PreflightInputs {
  subjectType: "content" | "idea";
  platform: Platform;
  format: string;
  title: string;
  description: string;
  script: string;
  durationSeconds: number | null;
  profile: {
    mainNiche: string;
    secondaryNiches: string[];
    audience: string;
    avoidTopics: string[];
    language: string;
  };
}

export interface AnalysisResult {
  findings: FindingDraft[];
  criteria: Criterion[];
  limitations: string[];
}

export function emptyResult(): AnalysisResult {
  return { findings: [], criteria: [], limitations: [] };
}
