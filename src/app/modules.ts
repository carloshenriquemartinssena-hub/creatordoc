import type { LucideIcon } from "lucide-react";
import {
  CalendarDays,
  Columns3,
  FlaskConical,
  Layers,
  ScanSearch,
  FolderOpen,
  GalleryHorizontal,
  LayoutTemplate,
  House,
  Infinity as InfinityIcon,
  Lightbulb,
  Send,
  Gauge,
  Settings,
  Target,
} from "lucide-react";

export type ModuleId =
  | "overview"
  | "ideavault"
  | "suggestions"
  | "strategy"
  | "calendar"
  | "production"
  | "preflight"
  | "experiments"
  | "productivity"
  | "publisher"
  | "carousel"
  | "assets"
  | "templates"
  | "analytics"
  | "settings";

/**
 * Real state of every module (spec §4: the sidebar must never present an
 * unavailable module as operational). Update when a module ships.
 */
export type ModuleStatus = "available" | "building" | "planned";

export interface ModuleDef {
  id: ModuleId;
  name: string;
  icon: LucideIcon;
  status: ModuleStatus;
  group: "create" | "improve" | "distribute" | "library" | "system";
  phase: number;
  summary: string;
  plan: string[];
  note?: string;
}

export const MODULES: ModuleDef[] = [
  {
    id: "overview",
    name: "Overview",
    icon: House,
    status: "available",
    group: "create",
    phase: 1,
    summary: "Sua consistência em um olhar: heatmap, sequência e atividade recente.",
    plan: [],
  },
  {
    id: "ideavault",
    name: "IdeaVault",
    icon: Lightbulb,
    status: "available",
    group: "create",
    phase: 1,
    summary: "Guarde, organize e amadureça ideias até virarem conteúdo.",
    plan: [],
  },
  {
    id: "suggestions",
    name: "Ideias sem fim",
    icon: InfinityIcon,
    status: "available",
    group: "create",
    phase: 1,
    summary: "Sugestões de conteúdo todo dia, montadas a partir do seu nicho, com abertura e roteiro.",
    plan: [],
  },
  {
    id: "strategy",
    name: "Content Strategy",
    icon: Layers,
    status: "available",
    group: "create",
    phase: 5,
    summary: "Séries com episódios planejados e as lacunas do seu catálogo.",
    plan: [
      "Séries com objetivo, público, formato, plataforma e frequência",
      "Episódios ligados a ideias, conteúdos e tarefas do Production Board",
      "Lacunas encontradas no seu catálogo, sempre com os itens que as sustentam",
    ],
  },
  {
    id: "calendar",
    name: "Content Calendar",
    icon: CalendarDays,
    status: "available",
    group: "create",
    phase: 1,
    summary: "Planeje quando cada conteúdo sai, em cada plataforma.",
    plan: [],
  },
  {
    id: "production",
    name: "Production Board",
    icon: Columns3,
    status: "available",
    group: "create",
    phase: 1,
    summary: "Acompanhe cada conteúdo do roteiro à publicação.",
    plan: [],
  },
  {
    id: "preflight",
    name: "Creator Preflight",
    icon: ScanSearch,
    status: "available",
    group: "improve",
    phase: 5,
    summary: "Revise título, descrição, roteiro, gancho e capa antes de publicar.",
    plan: [
      "Achados classificados: problema objetivo, oportunidade ou sugestão",
      "Cada achado com evidência, motivo e o que fazer",
      "Revisões parciais, histórico de versões e aprovação antes do Publisher",
    ],
  },
  {
    id: "experiments",
    name: "Experiments",
    icon: FlaskConical,
    status: "available",
    group: "improve",
    phase: 5,
    summary: "Hipóteses testadas com cuidado: o que mudou, o que medir e o que aconteceu.",
    plan: [
      "Hipótese, variável, controle e métricas definidas antes",
      "Resultados reais digitados por você ou vindos das contas conectadas",
      "Conclusões cautelosas: nada de causa a partir de um antes e depois",
    ],
  },
  {
    id: "productivity",
    name: "Produtividade",
    icon: Gauge,
    status: "available",
    group: "improve",
    phase: 2,
    summary: "Metas, sessões de trabalho e o tempo de cada etapa, medidos pelo que você fez.",
    plan: [],
  },
  {
    id: "publisher",
    name: "Publisher",
    icon: Send,
    status: "available",
    group: "distribute",
    phase: 3,
    summary: "Prepare cada publicação uma vez, ajuste e confira por rede e conclua no app oficial.",
    plan: [
      "Texto, data e status independentes para YouTube, TikTok e Instagram",
      "Conferência de limites antes de abrir o app da rede",
      "Envio direto pelas APIs oficiais quando as contas puderem ser conectadas (OAuth, sem senha)",
    ],
  },
  {
    id: "carousel",
    name: "Carousel Studio",
    icon: GalleryHorizontal,
    status: "available",
    group: "distribute",
    phase: 4,
    summary: "Monte carrosséis para Instagram e TikTok com pré-visualização ao vivo.",
    plan: [
      "Slides com imagens, textos, fontes, cores e fundos",
      "Reordenar, duplicar e redimensionar slides",
      "Modelos reutilizáveis e exportação de imagens",
    ],
  },
  {
    id: "assets",
    name: "Asset Manager",
    icon: FolderOpen,
    status: "available",
    group: "library",
    phase: 2,
    summary: "Uma biblioteca dos seus vídeos, imagens, áudios e documentos.",
    plan: [
      "Referências aos arquivos originais, sem duplicar nada",
      "Tags, categorias e associação a conteúdos",
      "Detecção de arquivos movidos ou ausentes",
    ],
  },
  {
    id: "templates",
    name: "Templates",
    icon: LayoutTemplate,
    status: "available",
    group: "library",
    phase: 2,
    summary: "Pontos de partida reutilizáveis para novos conteúdos.",
    plan: [],
  },
  {
    id: "analytics",
    name: "Creator Analytics",
    icon: Target,
    status: "available",
    group: "library",
    phase: 3,
    summary: "Visualizações, engajamento e as melhores publicações, a partir dos relatórios que você exporta.",
    plan: [
      "Leitura direta das contas pelas APIs oficiais, quando puderem ser conectadas",
      "Retenção e comparação entre formatos",
    ],
  },
  {
    id: "settings",
    name: "Settings",
    icon: Settings,
    status: "available",
    group: "system",
    phase: 1,
    summary: "Preferências, backup, exportação e informações do aplicativo.",
    plan: [],
  },
];

export const GROUP_LABEL: Record<ModuleDef["group"], string> = {
  create: "Criar",
  improve: "Melhorar",
  distribute: "Distribuir",
  library: "Biblioteca",
  system: "",
};

export const STATUS_LABEL: Record<ModuleStatus, string> = {
  available: "Disponível",
  building: "Em desenvolvimento",
  planned: "Planejado",
};

export function moduleById(id: string): ModuleDef {
  return MODULES.find((m) => m.id === id) ?? MODULES[0]!;
}
