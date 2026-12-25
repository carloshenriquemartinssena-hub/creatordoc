import { fmt } from "@/lib/time";
import type { SyncDifference } from "@/services/sync";

/** What a synced table holds, in the words the screens use. */
const ENTITY: Record<string, string> = {
  ideas: "Ideia",
  content_items: "Conteúdo",
  content_platforms: "Rede do conteúdo",
  content_templates: "Modelo",
  calendar_events: "Evento do calendário",
  tasks: "Tarefa",
  series: "Série",
  tags: "Etiqueta",
  creator_profiles: "Perfil",
  goals: "Meta",
  assets: "Arquivo",
  carousels: "Carrossel",
  carousel_slides: "Slide",
  publications: "Publicação",
  publication_targets: "Publicação por rede",
  autopsies: "Autópsia do Desflopa",
  experiments: "Experimento",
  personas: "Persona",
  assistant_threads: "Conversa do Assistente",
  preflight_reviews: "Revisão do Preflight",
  reference_links: "Link de referência",
  work_sessions: "Sessão de trabalho",
};

const FIELD: Record<string, string> = {
  title: "Título",
  name: "Nome",
  display_name: "Nome de exibição",
  handles: "@ nas redes",
  avatar: "Foto de perfil",
  main_niche: "Nicho",
  audience: "Público",
  communication_style: "Jeito de falar",
  language: "Idioma",
  region: "Região",
  category: "Categoria",
  priority: "Prioridade",
  platform: "Rede",
  format: "Formato",
  scheduled_at: "Data agendada",
  due_at: "Prazo",
  published_at: "Publicado em",
  starts_at: "Início",
  ends_at: "Fim",
  url: "Link",
  published_url: "Link publicado",
  objective: "Objetivo",
  intention: "Intenção",
  posted_at: "Postado em",
  metrics: "Números",
  color: "Cor",
  period: "Período",
  metric: "Métrica",
  target: "Alvo",
  timezone: "Fuso",
  variable: "Variável",
  success_criteria: "Critério de sucesso",
};

export function entityLabel(entity: string): string {
  return ENTITY[entity] ?? "Item";
}

export function fieldLabel(field: string): string {
  return FIELD[field] ?? field.replace(/_/g, " ");
}

/** A stored value as the person reads it. */
export function valueText(d: Pick<SyncDifference, "field">, v: unknown): string {
  if (v === null || v === undefined || v === "") return "(vazio)";
  if (typeof v === "number") return /_at$|_on$/.test(d.field) && v > 1e11 ? fmt.dateTime(v) : v.toLocaleString("pt-BR");
  if (typeof v !== "string") return JSON.stringify(v);
  if (d.field === "avatar") return v.startsWith("data:image/") ? "outra foto" : v;
  const t = v.trim();
  if (t.startsWith("{") || t.startsWith("[")) {
    try {
      const j: unknown = JSON.parse(t);
      if (Array.isArray(j)) return j.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(", ") || "(vazio)";
      if (j && typeof j === "object") {
        const parts = Object.entries(j as Record<string, unknown>)
          .filter(([, x]) => x !== null && x !== "")
          .map(([k, x]) => `${k}: ${String(x)}`);
        return parts.join(" · ") || "(vazio)";
      }
    } catch {
      // Not JSON after all: shown as typed.
    }
  }
  return v;
}
