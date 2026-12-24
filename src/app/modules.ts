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
  MessageCircle,
  Send,
  Gauge,
  Settings,
  Sun,
  Syringe,
  Store,
  UsersRound,
  Target,
} from "lucide-react";

export type ModuleId =
  | "today"
  | "overview"
  | "assistant"
  | "ideavault"
  | "suggestions"
  | "strategy"
  | "calendar"
  | "production"
  | "preflight"
  | "desflopa"
  | "experiments"
  | "productivity"
  | "publisher"
  | "carousel"
  | "assets"
  | "templates"
  | "analytics"
  | "store"
  | "community"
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
  /** In the short menu (the rest sits under "Mais ferramentas"). */
  essential: boolean;
  /** One line in Portuguese, shown on hover over the (English) name. */
  hint: string;
  /** "Para que serve?": what it is for, in 2 or 3 sentences, and the first step. */
  help: { what: string; first: string };
}

export const MODULES: ModuleDef[] = [
  {
    id: "today",
    name: "Hoje",
    icon: Sun,
    status: "available",
    group: "create",
    phase: 1,
    summary: "O que fazer hoje: a ideia do dia, o melhor horário, a meta da semana e a sua sequência.",
    plan: [],
    essential: true,
    hint: "Hoje — a ideia do dia e o que fazer agora",
    help: {
      what: "É a sua página inicial. Traz uma ideia nova do seu nicho todo dia (vire roteiro ou guarde com um toque), o melhor horário para postar hoje, a meta da semana, a sua sequência de dias criando e ideias paradas no IdeaVault.",
      first: "Toque em Virar roteiro na ideia do dia, ou em Outra ideia até achar uma que combine com você.",
    },
  },
  {
    id: "overview",
    name: "Overview",
    icon: House,
    status: "available",
    group: "create",
    phase: 1,
    summary: "Sua consistência em um olhar: heatmap, sequência e atividade recente.",
    plan: [],
    essential: false,
    hint: "Visão geral — seu ritmo e o mapa do ano",
    help: {
      what: "Mostra o seu ritmo de trabalho ao longo das semanas: o mapa do ano, as atividades recentes, as próximas publicações e as ideias aprovadas.",
      first: "Toque em Criação rápida para cadastrar o seu primeiro vídeo, ou siga os Primeiros passos.",
    },
  },
  {
    id: "assistant",
    name: "Assistente",
    icon: MessageCircle,
    status: "available",
    group: "create",
    phase: 5,
    summary: "Converse com a IA que você conectou, com os dados do app que você escolher.",
    plan: [],
    essential: true,
    hint: "Converse com a IA sobre o seu conteúdo",
    help: {
      what: "Um chat com a IA que você conectou em Configurações. Ela pode ver o que você escolher (perfil, conteúdos, ideias, agenda) e sugerir criar ou mudar algo; nada muda sem você tocar em aplicar.",
      first: "Conecte uma IA em Configurações → Conexões de IA e faça uma pergunta.",
    },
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
    essential: true,
    hint: "Cofre de ideias — guarde e organize ideias",
    help: {
      what: "Um lugar para guardar toda ideia que aparecer, antes que ela se perca. Dá para organizar por categoria, marcar favoritas e transformar uma ideia em conteúdo quando ela estiver pronta.",
      first: "Toque em Nova ideia (ou aperte N) e escreva só o título; o resto pode vir depois.",
    },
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
    essential: true,
    hint: "Sugestões de conteúdo do seu nicho, todo dia",
    help: {
      what: "Sugestões de vídeos montadas a partir do nicho e do público do seu perfil, cada uma com uma frase de abertura e os passos para gravar. Nada é inventado sobre números ou tendências.",
      first: "Preencha o seu nicho no perfil e guarde as sugestões que gostar como ideia.",
    },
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
    essential: false,
    hint: "Estratégia — séries e o que falta no seu catálogo",
    help: {
      what: "Organize os seus conteúdos em séries (quadros que se repetem) e veja as lacunas do catálogo, sempre com os itens que mostram cada lacuna.",
      first: "Crie uma série com um objetivo e uma frequência, e ligue a ela os episódios.",
    },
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
    essential: true,
    hint: "Calendário — quando cada conteúdo sai",
    help: {
      what: "Mostra no calendário o dia de cada conteúdo, em cada plataforma. Arraste um conteúdo para outro dia para remarcar.",
      first: "Toque em um dia para marcar um conteúdo nele.",
    },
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
    essential: true,
    hint: "Quadro de produção — do roteiro à publicação",
    help: {
      what: "Acompanhe cada vídeo pelas etapas: ideia, roteiro, gravação, edição e publicação. Cada coluna é uma etapa; arraste o cartão quando o trabalho avançar.",
      first: "Toque em Novo conteúdo (ou aperte C) e coloque-o na etapa em que ele está.",
    },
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
    essential: true,
    hint: "Revisão antes de publicar",
    help: {
      what: "Revisa título, descrição, roteiro, gancho e capa antes de você publicar, apontando problemas objetivos e oportunidades, sempre com o motivo.",
      first: "Escolha um conteúdo e toque em Revisar.",
    },
  },
  {
    id: "desflopa",
    name: "Desflopa",
    icon: Syringe,
    status: "available",
    group: "improve",
    phase: 5,
    summary: "Autópsia do vídeo que flopou e a Vacina para postar de novo, melhor.",
    plan: [
      "Autópsia: o vídeo e as métricas apontam onde o público desistiu e por quê",
      "Medições no aparelho, sem internet: luz, ritmo, cortes, áudio, gancho e final",
      "Vacina: correções, outro formato com dicas de ouro, roteiro novo e comparação da versão 1 com a 2",
    ],
    essential: true,
    hint: "Desflopa — dê uma segunda chance ao vídeo que flopou",
    help: {
      what: "Você envia o vídeo que não performou e os números da plataforma; o app mostra onde o público desistiu, as causas prováveis com a evidência e um plano para refazer o mesmo conteúdo melhor.",
      first: "Toque em Nova Autópsia, escolha o vídeo que você postou e depois mande o print dos resultados: o app lê tudo sozinho.",
    },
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
    essential: false,
    hint: "Experimentos — teste uma mudança e veja o resultado",
    help: {
      what: "Para testar uma mudança com cuidado (por exemplo, outro estilo de capa): você define o que muda, o que medir e depois anota o que aconteceu.",
      first: "Crie um experimento com uma hipótese simples.",
    },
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
    essential: false,
    hint: "Metas e tempo de trabalho",
    help: {
      what: "Metas, sessões de trabalho e quanto tempo cada etapa leva, medidos só pelo que você registrou no app. O computador nunca é monitorado.",
      first: "Crie uma meta, como publicar 3 conteúdos por semana.",
    },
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
    essential: true,
    hint: "Publicação — prepare o post de cada rede",
    help: {
      what: "Prepare o texto, a data e os arquivos de cada publicação uma vez, ajuste por rede e confira os limites antes de abrir o app oficial (ou enviar para os rascunhos do TikTok).",
      first: "Escolha um conteúdo pronto e toque em Preparar publicação.",
    },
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
    essential: false,
    hint: "Estúdio de carrosséis para Instagram e TikTok",
    help: {
      what: "Monte carrosséis com imagens e textos, veja a prévia ao vivo e exporte as imagens.",
      first: "Toque em Novo carrossel e escolha um tamanho.",
    },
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
    essential: false,
    hint: "Biblioteca de arquivos — vídeos, imagens e áudios",
    help: {
      what: "Uma lista dos seus arquivos de mídia, sem copiar nada: o IMUNIXX guarda só onde cada arquivo está, com tags e ligação aos conteúdos.",
      first: "Toque em Adicionar arquivos.",
    },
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
    essential: false,
    hint: "Modelos prontos para novos conteúdos",
    help: {
      what: "Modelos reutilizáveis: salve a estrutura de um conteúdo que dá certo e comece os próximos a partir dela.",
      first: "Abra um conteúdo e salve-o como modelo, ou crie um modelo do zero.",
    },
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
    essential: false,
    hint: "Resultados — números dos relatórios que você exporta",
    help: {
      what: "Mostra visualizações, engajamento e os melhores posts a partir dos relatórios que você baixa de cada rede. Nenhum número é estimado.",
      first: "Exporte o relatório da sua rede e toque em Importar.",
    },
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
    essential: false,
    hint: "Configurações",
    help: {
      what: "Perfil, notificações, sincronização, conexões de IA e, em Avançado, backup, exportação, licença e atualizações.",
      first: "Comece preenchendo o seu perfil.",
    },
  },
];

MODULES.splice(MODULES.length - 1, 0,
  {
    id: "store",
    name: "Loja",
    icon: Store,
    status: "available",
    group: "library",
    phase: 1,
    summary: "Recursos extras opcionais para turbinar o app do seu jeito. Em breve.",
    plan: [],
    essential: true,
    hint: "Loja — recursos extras opcionais (em breve)",
    help: {
      what: "Uma vitrine de recursos extras e opcionais, para você escolher só o que faz sentido para o seu conteúdo. Tudo o que o app já faz continua incluso. As compras ainda não estão abertas: por enquanto você conhece os recursos e marca os que quer.",
      first: "Filtre por categoria e toque num recurso para ver para que serve e para quem é ideal.",
    },
  },
  {
    id: "community",
    name: "Comunidade",
    icon: UsersRound,
    status: "available",
    group: "library",
    phase: 1,
    summary: "Em breve: os criadores mais dedicados do mês em destaque, com foto e @.",
    plan: [],
    essential: true,
    hint: "Comunidade — destaques do mês (em breve)",
    help: {
      what: "Em breve, todo mês uma atualização traz os criadores mais dedicados do mês anterior em destaque, com foto, nome e @. Para aparecer, preencha a foto e o seu @ no perfil.",
      first: "Toque em Preparar o meu perfil e coloque a sua foto e o seu @.",
    },
  },
);

/** Modules the person may hide from the menu (the start screen and Settings stay). */
export const HIDEABLE = (id: ModuleId) => id !== "today" && id !== "settings";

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

/** Shown on the short menu, in this order. */
export const ESSENTIAL_ORDER: ModuleId[] = ["today", "suggestions", "ideavault", "preflight", "desflopa", "production", "calendar", "publisher", "assistant", "store", "community"];

/** The explanation part of a hint ("Visão geral — seu ritmo…" → "seu ritmo…"). */
export function hintText(m: ModuleDef): string {
  return m.hint.split(" — ").pop() ?? "";
}

export function moduleById(id: string): ModuleDef {
  return MODULES.find((m) => m.id === id) ?? MODULES[0]!;
}
