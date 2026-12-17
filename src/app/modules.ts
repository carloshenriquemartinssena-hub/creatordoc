import type { LucideIcon } from "lucide-react";
import {
  CalendarDays,
  Columns3,
  FolderOpen,
  GalleryHorizontal,
  House,
  Lightbulb,
  Send,
  Gauge,
  Settings,
  Target,
} from "lucide-react";

export type ModuleId =
  | "overview"
  | "ideavault"
  | "calendar"
  | "production"
  | "productivity"
  | "publisher"
  | "carousel"
  | "assets"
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
  group: "create" | "distribute" | "library" | "system";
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
    id: "productivity",
    name: "Produtividade",
    icon: Gauge,
    status: "available",
    group: "create",
    phase: 2,
    summary: "Metas, sessões de trabalho e o tempo de cada etapa, medidos pelo que você fez.",
    plan: [],
  },
  {
    id: "publisher",
    name: "Publisher",
    icon: Send,
    status: "planned",
    group: "distribute",
    phase: 3,
    summary: "Prepare e publique no YouTube, TikTok e Instagram pelas APIs oficiais.",
    plan: [
      "Conexão por autorização oficial (OAuth), sem pedir senha",
      "Metadados, data e fuso independentes por plataforma",
      "Publicação imediata, em massa ou híbrida, com fila independente por destino",
      "Validação de formato, tamanho, duração e proporção antes de enviar",
    ],
    note: "Cada integração só é ativada depois de aprovada pela plataforma. Até lá, nada é publicado em seu nome.",
  },
  {
    id: "carousel",
    name: "Carousel Studio",
    icon: GalleryHorizontal,
    status: "planned",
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
    status: "planned",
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
    id: "analytics",
    name: "Creator Analytics",
    icon: Target,
    status: "planned",
    group: "library",
    phase: 3,
    summary: "Desempenho dos seus conteúdos nas contas que você conectar.",
    plan: [
      "Visualizações, retenção e engajamento pelas APIs oficiais",
      "Comparação entre plataformas e formatos",
      "Dados guardados no seu computador, atualizados só quando você pedir",
    ],
    note: "Depende da conexão das contas (YouTube primeiro). Metas e produtividade já estão no módulo Produtividade.",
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
