/** Kinds of work session the creator can record (SPEC-EXPANSION §7). */
export const SESSION_KINDS = [
  { id: "ideation", label: "Ideação" },
  { id: "scripting", label: "Roteiro" },
  { id: "recording", label: "Gravação" },
  { id: "editing", label: "Edição" },
  { id: "thumbnail", label: "Thumbnail" },
  { id: "publishing_prep", label: "Preparar publicação" },
  { id: "publishing", label: "Publicação" },
  { id: "repurposing", label: "Reaproveitamento" },
  { id: "other", label: "Outro" },
] as const;
export type SessionKind = (typeof SESSION_KINDS)[number]["id"];
export const SESSION_KIND_LABEL = Object.fromEntries(SESSION_KINDS.map((k) => [k.id, k.label])) as Record<
  SessionKind,
  string
>;
