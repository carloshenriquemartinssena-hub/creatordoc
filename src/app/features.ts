import type { Platform } from "@/services/repos/content";

/**
 * Central feature registry (docs/SPEC-EXPANSION.md §15.5–15.7, ADR 0004).
 *
 * `modules.ts` says where a module stands on the roadmap (for navigation);
 * this file says whether a feature can run *now*, and why not. Every feature
 * that talks to anything outside the computer is classified by who could pay:
 *
 *   A  fully local
 *   B  external service paid directly by the user
 *   C  external service with a genuinely usable free access option
 *   D  needs developer-owned infrastructure or recurring developer spending
 *
 * A feature reaches users only when `released` is true in the shipped build.
 * Unreleased features resolve to "disabled" and their screens are not routed.
 * Development builds (`CREATORDOC_DEV_FEATURES=1`) can resolve them for real,
 * which keeps development access separate from what an installer contains.
 */

export const FEATURE_STATES = [
  "available",
  "disabled",
  "setup_required",
  "local_only",
  "external_provider_required",
  "temporarily_unavailable",
  "authorization_required",
] as const;
export type FeatureState = (typeof FEATURE_STATES)[number];

export const STATE_LABEL: Record<FeatureState, string> = {
  available: "Disponível",
  disabled: "Indisponível",
  setup_required: "Requer configuração",
  local_only: "Só processamento local",
  external_provider_required: "Requer provedor externo",
  temporarily_unavailable: "Temporariamente indisponível",
  authorization_required: "Requer autorização",
};

export type CostClass = "A" | "B" | "C" | "D";

export const COST_CLASS_LABEL: Record<CostClass, string> = {
  A: "Totalmente local",
  B: "Serviço externo pago pelo usuário",
  C: "Serviço externo com acesso gratuito",
  D: "Infraestrutura do desenvolvedor",
};

/** What must be true on this computer before a released feature can run. */
export type Requirement = "desktop" | "ai_provider" | "external_ai" | "platform_account" | "user_api_key";

export type FeatureId =
  | "creator_profile"
  | "productivity"
  | "creator_preflight"
  | "desflopa"
  | "viral_web"
  | "asset_manager"
  | "content_templates"
  | "carousel_studio"
  | "publisher_prepare"
  | "quick_create"
  | "content_suggestions"
  | "analytics_import"
  | "local_notifications"
  | "content_strategy"
  | "creator_experiments"
  | "ai_assist"
  | "ai_assistant_chat"
  | "app_updates"
  | "feedback"
  | "donation"
  | "today"
  | "store"
  | "community"
  | "best_times"
  | "license"
  | "device_sync"
  | "ai_local"
  | "ai_external"
  | "repurposer_text"
  | "repurposer_transcription"
  | "youtube_connect"
  | "instagram_connect"
  | "tiktok_connect"
  | "creator_analytics"
  | "hashtag_suggestions"
  | "trend_radar_youtube";

export interface FeatureDef {
  id: FeatureId;
  name: string;
  /** Expansion stage that delivers it (docs/EXPANSION-PLAN.md §6). */
  stage: string;
  costClasses: CostClass[];
  /** Part of what installers built from this commit offer to users. */
  released: boolean;
  requires: Requirement[];
  /** Platforms whose account must be connected (with "platform_account"). */
  platforms?: Platform[];
  /** Every service outside the computer the feature may contact. */
  services: string[];
  /** What the user may be charged by a third party. Required for class B. */
  userCharges?: string;
  /** What could cost the developer. Required for class D. */
  developerCharges?: string;
  /** Explicit authorization from the product owner. Required for class D. */
  authorization?: string;
  /** What has to happen before `released` may be set to true. */
  releaseRequirements: string[];
}

const BROKER =
  "Serviço de troca de token no Cloudflare Workers (plano gratuito), conta do responsável pelo produto";
const BROKER_COST =
  "Nenhum no plano gratuito do Cloudflare Workers; ao atingir o limite diário o serviço recusa requisições em vez de cobrar";
const BROKER_AUTH =
  "Autorizado pelo responsável pelo produto em 17/12/2026: login de um ou dois cliques, hospedado no plano gratuito do Cloudflare Workers";

export const FEATURES: readonly FeatureDef[] = [
  {
    id: "creator_profile",
    name: "Perfil do criador",
    stage: "A",
    costClasses: ["A"],
    released: true,
    requires: [],
    services: [],
    releaseRequirements: [],
  },
  {
    id: "donation",
    name: "Apoie o IMUNIXX (doação por Pix)",
    stage: "A",
    costClasses: ["A"],
    released: true,
    requires: [],
    // The QR code is drawn on the device; the payment happens in the person's own bank app.
    services: [],
    releaseRequirements: [],
  },
  {
    id: "store",
    name: "Loja de recursos extras (vitrine, compras em breve)",
    stage: "A",
    costClasses: ["A"],
    released: true,
    requires: [],
    // A catalog built into the app; the wish list stays in local settings. Nothing is sold yet.
    services: [],
    releaseRequirements: [],
  },
  {
    id: "community",
    name: "Comunidade: destaques do mês (em breve) e foto de perfil",
    stage: "A",
    costClasses: ["A", "C"],
    released: true,
    requires: [],
    // Highlights and the monthly showcase come from a public file on GitHub (free);
    // an application goes to the community's Discord webhook only when the person sends it.
    services: ["GitHub (arquivo público do feed)", "Discord (webhook da comunidade)"],
    releaseRequirements: [],
  },
  {
    id: "today",
    name: "Tela Hoje (ideia do dia, sequência, meta da semana, melhor horário)",
    stage: "A",
    costClasses: ["A"],
    released: true,
    requires: [],
    // Built only from the local database and the embedded best-time studies.
    services: [],
    releaseRequirements: [],
  },
  {
    id: "best_times",
    name: "Melhores horários no calendário",
    stage: "A",
    costClasses: ["A"],
    released: true,
    requires: [],
    // Published studies built into the app, plus the person's own published posts.
    services: [],
    releaseRequirements: [],
  },
  {
    id: "productivity",
    name: "Produtividade e metas",
    stage: "B",
    costClasses: ["A"],
    released: true,
    requires: [],
    services: [],
    releaseRequirements: [],
  },
  {
    id: "creator_preflight",
    name: "Creator Preflight (revisão antes de publicar)",
    stage: "P",
    costClasses: ["A"],
    released: true,
    requires: [],
    services: [],
    releaseRequirements: [],
  },
  {
    // Video and screenshots are read on the device (the OCR engine ships with
    // the app); only the optional AI reading sends text, through AiAction, or
    // the person carries it to their own AI app (ADR 0021).
    id: "desflopa",
    name: "Desflopa (autópsia do vídeo que flopou e Vacina)",
    stage: "P",
    costClasses: ["A", "B"],
    released: true,
    requires: [],
    services: ["Opcional: IA escolhida pelo usuário para ler o roteiro (OpenRouter, Ollama, OpenAI, Anthropic ou Google Gemini), ou o app de IA dele, levado pelo próprio usuário"],
    userCharges: "Só se o usuário pedir a leitura com IA e escolher um modelo pago no provedor que conectou",
    releaseRequirements: [],
  },
  {
    // Educational only: no scoring. Example links open in the user's browser.
    id: "viral_web",
    name: "The Viral Web (como as pessoas consomem conteúdo)",
    stage: "P",
    costClasses: ["A"],
    released: true,
    requires: [],
    services: [],
    releaseRequirements: [],
  },
  {
    id: "asset_manager",
    name: "Asset Manager (biblioteca de arquivos)",
    stage: "W",
    costClasses: ["A"],
    released: true,
    requires: [],
    services: [],
    releaseRequirements: [],
  },
  {
    id: "content_templates",
    name: "Templates de conteúdo",
    stage: "W",
    costClasses: ["A"],
    released: true,
    requires: [],
    services: [],
    releaseRequirements: [],
  },
  {
    id: "carousel_studio",
    name: "Carousel Studio (slides e exportação PNG)",
    stage: "D",
    costClasses: ["A"],
    released: true,
    requires: [],
    services: [],
    releaseRequirements: [],
  },
  {
    id: "publisher_prepare",
    name: "Publisher: preparar, validar e concluir no app oficial",
    stage: "D",
    costClasses: ["A"],
    released: true,
    requires: [],
    services: [],
    releaseRequirements: [],
  },
  {
    id: "quick_create",
    name: "Criação rápida: vídeo pronto, passo a passo, até o Publisher",
    stage: "D",
    costClasses: ["A"],
    released: true,
    requires: [],
    services: [],
    releaseRequirements: [],
  },
  {
    id: "content_suggestions",
    name: "Ideias sem fim: sugestões de conteúdo pelo nicho, no aparelho",
    stage: "D",
    costClasses: ["A"],
    released: true,
    requires: [],
    services: [],
    releaseRequirements: [],
  },
  {
    id: "analytics_import",
    name: "Creator Analytics por relatórios importados",
    stage: "D",
    costClasses: ["A"],
    released: true,
    requires: [],
    services: [],
    releaseRequirements: [],
  },
  {
    id: "local_notifications",
    name: "Notificações locais",
    stage: "W",
    costClasses: ["A"],
    released: true,
    requires: [],
    services: [],
    releaseRequirements: [],
  },
  {
    id: "content_strategy",
    name: "Séries e lacunas do catálogo",
    stage: "P",
    costClasses: ["A"],
    released: true,
    requires: [],
    services: [],
    releaseRequirements: [],
  },
  {
    id: "creator_experiments",
    name: "Experimentos de conteúdo",
    stage: "P",
    costClasses: ["A"],
    released: true,
    requires: [],
    services: [],
    releaseRequirements: [],
  },
  {
    id: "ai_assist",
    name: "Sugestões com IA e simulação de personas",
    stage: "P",
    costClasses: ["A", "B"],
    released: true,
    requires: ["desktop", "ai_provider"],
    services: ["IA escolhida pelo usuário: OpenRouter, Ollama, OpenAI, Anthropic ou Google Gemini"],
    userCharges: "Só se o usuário escolher um modelo pago no provedor que conectou",
    releaseRequirements: [],
  },
  {
    id: "ai_assistant_chat",
    name: "Assistente (conversa com a IA dentro do app)",
    stage: "P",
    costClasses: ["A", "B"],
    released: true,
    requires: ["desktop", "ai_provider"],
    services: ["IA escolhida pelo usuário: OpenRouter, Ollama, OpenAI, Anthropic ou Google Gemini"],
    userCharges: "Só se o usuário escolher um modelo pago no provedor que conectou",
    releaseRequirements: [],
  },
  {
    id: "app_updates",
    name: "Atualizações do aplicativo",
    stage: "v1",
    costClasses: ["C"],
    released: true,
    requires: ["desktop"],
    services: ["GitHub Releases (repositório público de instaladores, gratuito)"],
    releaseRequirements: [],
  },
  {
    id: "license",
    name: "Licença vitalícia e teste grátis de 15 dias",
    stage: "v1",
    costClasses: ["A", "C"],
    released: true,
    requires: ["desktop"],
    services: [
      "Chave de licença conferida no próprio computador (assinatura digital, sem internet)",
      "Microsoft Store, só nas cópias instaladas pela Store: o Windows informa a licença (gratuito)",
    ],
    developerCharges:
      "Nenhum: as chaves são geradas e enviadas por e-mail pelo Google Apps Script gratuito da conta do vendedor; o aplicativo nunca fala com ele",
    releaseRequirements: [],
  },
  {
    id: "device_sync",
    name: "Sincronização entre celular e computador",
    stage: "Sync",
    costClasses: ["C"],
    released: true,
    requires: ["desktop"],
    services: [
      "Google OAuth (login com a conta Google do próprio usuário, permissão drive.appdata)",
      "Google Drive API: pasta oculta do IMUNIXX no Drive do usuário (gratuito; ocupa o espaço da conta dele)",
      "Arquivos (opcional, ligado pelo usuário): vídeos e imagens até 500 MB na mesma pasta oculta, no espaço da conta Google dele",
    ],
    developerCharges:
      "Nenhum: projeto gratuito no Google Cloud do responsável pelo produto, sem servidor; os arquivos ficam no Drive de cada usuário",
    releaseRequirements: [],
  },
  {
    id: "feedback",
    name: "Enviar sugestão",
    stage: "v1",
    costClasses: ["C"],
    released: true,
    requires: [],
    services: ["GitHub Discussions, aberto no navegador (gratuito; publicar exige conta no GitHub)"],
    releaseRequirements: [],
  },
  {
    id: "ai_local",
    name: "IA local",
    stage: "IA",
    costClasses: ["A"],
    released: true,
    requires: ["desktop", "ai_provider"],
    services: ["Ollama, instalado pelo usuário neste computador"],
    releaseRequirements: [],
  },
  {
    id: "ai_external",
    name: "IA de provedor externo",
    stage: "IA",
    costClasses: ["B"],
    released: true,
    requires: ["desktop", "external_ai"],
    services: ["OpenRouter (login no navegador)", "OpenAI, Anthropic ou Google Gemini (chave do próprio usuário)"],
    userCharges: "O provedor escolhido pode cobrar do usuário pelo uso, conforme o plano dele",
    releaseRequirements: [],
  },
  {
    id: "repurposer_text",
    name: "Reaproveitador de conteúdo (texto)",
    stage: "F1",
    costClasses: ["A", "B"],
    released: false,
    requires: ["desktop", "ai_provider"],
    services: ["IA configurada pelo usuário (local ou externa)"],
    userCharges: "Só se o usuário escolher um provedor de IA externo pago",
    releaseRequirements: ["Etapa F1 concluída e testada"],
  },
  {
    id: "repurposer_transcription",
    name: "Transcrição local para cortes",
    stage: "F2",
    costClasses: ["A"],
    released: false,
    requires: ["desktop"],
    services: ["Download do modelo de transcrição, só com consentimento"],
    releaseRequirements: ["Etapa F2 concluída e testada"],
  },
  {
    id: "youtube_connect",
    name: "Conectar YouTube",
    stage: "C",
    costClasses: ["C"],
    released: false,
    requires: ["desktop"],
    services: ["Google OAuth", "YouTube Data API", "YouTube Analytics API"],
    releaseRequirements: [
      "Verificação do app no Google (domínio próprio, política de privacidade, vídeo de demonstração)",
    ],
  },
  {
    id: "instagram_connect",
    name: "Conectar Instagram",
    stage: "C",
    costClasses: ["C", "D"],
    released: false,
    requires: ["desktop"],
    services: ["Instagram API com login do Instagram", BROKER],
    developerCharges: BROKER_COST,
    authorization: BROKER_AUTH,
    releaseRequirements: ["Revisão do app pela Meta", "Serviço de troca de token publicado"],
  },
  {
    id: "tiktok_connect",
    name: "Enviar para o TikTok",
    stage: "C",
    costClasses: ["C"],
    // Paused on 23/12/2026 with every direct send (src/app/flags.ts DIRECT_SEND):
    // the code stays for when the product invests in each network's terms.
    released: false,
    requires: ["desktop"],
    services: [
      "No computador: a página de envio do TikTok no navegador do usuário (legenda copiada, vídeo mostrado na pasta; sem login no IMUNIXX)",
      "Contas de teste (app em sandbox no TikTok for Developers): TikTok Login Kit para desktop (login com a conta TikTok do próprio usuário; permissão user.info.basic)",
      "TikTok Content Posting API: vídeo como rascunho na caixa de entrada do usuário (permissão video.upload; gratuito)",
      "No celular: o app do TikTok do próprio aparelho, pelo compartilhamento do Android (sem login)",
    ],
    developerCharges:
      "Nenhum: app gratuito no TikTok for Developers do responsável pelo produto, sem servidor; cada usuário conecta a própria conta",
    releaseRequirements: ["Decisão do responsável pelo produto de reativar o envio direto (DIRECT_SEND em src/app/flags.ts)"],
  },
  {
    id: "creator_analytics",
    name: "Creator Analytics",
    stage: "C",
    costClasses: ["C"],
    released: false,
    requires: ["desktop", "platform_account"],
    platforms: ["youtube", "instagram", "tiktok"],
    services: ["APIs oficiais das plataformas conectadas"],
    releaseRequirements: ["Etapa C concluída e testada", "Ao menos uma plataforma liberada"],
  },
  {
    id: "hashtag_suggestions",
    name: "Sugestões de hashtags",
    stage: "E",
    costClasses: ["A", "B"],
    released: false,
    requires: ["desktop", "ai_provider"],
    services: ["IA configurada pelo usuário (local ou externa)"],
    userCharges: "Só se o usuário escolher um provedor de IA externo pago",
    releaseRequirements: ["Etapa E concluída e testada"],
  },
  {
    id: "trend_radar_youtube",
    name: "Trend Radar (YouTube)",
    stage: "D",
    costClasses: ["C"],
    released: false,
    requires: ["desktop", "user_api_key"],
    services: ["YouTube Data API com a chave gratuita do próprio usuário"],
    releaseRequirements: ["Etapa D concluída e testada"],
  },
];

/** Development builds only: set by `CREATORDOC_DEV_FEATURES=1` at build time. */
export const DEV_FEATURES_BUILD: boolean = __DEV_FEATURES__;

export function feature(id: FeatureId): FeatureDef {
  const def = FEATURES.find((f) => f.id === id);
  if (!def) throw new Error(`Recurso desconhecido: ${id}`);
  return def;
}

/** What this computer offers right now. Filled in by the stages that add each part. */
export interface FeatureContext {
  desktop: boolean;
  /** Which kinds of AI provider are configured and enabled. */
  ai?: { local: boolean; external: boolean };
  /** The user's master switch for external AI (§15.2). */
  externalAiAllowed?: boolean;
  connected?: Partial<Record<Platform, boolean>>;
  hasUserApiKey?: boolean;
  /** Last failure of a feature's integration, explained to the user. */
  failures?: Partial<Record<FeatureId, string>>;
}

export interface Availability {
  state: FeatureState;
  /** Plain-language reason, shown wherever the feature is unavailable. */
  reason: string;
}

/**
 * The state of a feature on this computer. Pure, so every rule is tested.
 * `devBuild` defaults to the build flag; tests pass it explicitly.
 */
export function availability(def: FeatureDef, ctx: FeatureContext, devBuild = DEV_FEATURES_BUILD): Availability {
  if (!def.released && !devBuild) {
    return { state: "disabled", reason: "Ainda não liberado nesta versão do IMUNIXX." };
  }
  if (def.costClasses.includes("D") && !def.authorization) {
    return { state: "disabled", reason: "Depende de infraestrutura do desenvolvedor sem autorização." };
  }
  if (def.requires.includes("desktop") && !ctx.desktop) {
    return { state: "disabled", reason: "Disponível no aplicativo desktop, não na pré-visualização no navegador." };
  }
  const failure = ctx.failures?.[def.id];
  if (failure) return { state: "temporarily_unavailable", reason: failure };

  if (def.requires.includes("platform_account")) {
    const platforms = def.platforms ?? [];
    if (!platforms.some((p) => ctx.connected?.[p])) {
      return { state: "authorization_required", reason: "Conecte uma conta de plataforma para usar este recurso." };
    }
  }
  if (def.requires.includes("user_api_key") && !ctx.hasUserApiKey) {
    return { state: "setup_required", reason: "Informe sua chave de API gratuita nas configurações." };
  }
  const externalAllowed = ctx.externalAiAllowed !== false;
  if (def.requires.includes("external_ai")) {
    if (!externalAllowed) {
      return { state: "disabled", reason: "A IA externa está desligada nas configurações." };
    }
    if (!ctx.ai?.external) {
      return { state: "external_provider_required", reason: "Configure um provedor de IA externo com a sua chave." };
    }
  }
  if (def.requires.includes("ai_provider")) {
    const local = ctx.ai?.local ?? false;
    const external = (ctx.ai?.external ?? false) && externalAllowed;
    if (!local && !external) {
      return {
        state: "setup_required",
        reason: ctx.ai?.external
          ? "A IA externa está desligada e não há IA local configurada."
          : "Configure um provedor de IA, local ou externo.",
      };
    }
    if (!external) return { state: "local_only", reason: "Usando apenas a IA local deste computador." };
  }
  return { state: "available", reason: "" };
}
