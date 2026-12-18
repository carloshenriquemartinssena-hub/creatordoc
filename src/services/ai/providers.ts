/**
 * The AI providers a creator can connect (docs/adr/0009). All of them are
 * the creator's own accounts: IMUNIXX has no AI server and pays for nothing.
 */
export const AI_PROVIDERS = ["openrouter", "ollama", "openai", "anthropic", "gemini"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export interface ProviderInfo {
  id: AiProvider;
  name: string;
  /** How the connection is made. */
  connect: "oauth" | "local" | "key";
  /** Where the content goes when this provider is used. */
  destination: string;
  /** Plain-language cost note shown before connecting. */
  cost: string;
  /** Where the creator gets a key (for "key" providers). */
  keyUrl?: string;
  keyHint?: string;
  /** Models offered before the list loads or when it cannot. */
  suggestedModels: string[];
  /** Data handling note, linked so the creator can read the provider's terms. */
  privacyUrl: string;
}

export const PROVIDER_INFO: Record<AiProvider, ProviderInfo> = {
  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    connect: "oauth",
    destination: "servidores do OpenRouter e do modelo escolhido (OpenAI, Anthropic, Google, Meta…)",
    cost: "Entrar é grátis. Há modelos gratuitos (com limite diário); os outros cobram por uso dos créditos da sua conta no OpenRouter.",
    suggestedModels: ["openrouter/auto", "openai/gpt-5-mini", "anthropic/claude-sonnet-4.5", "google/gemini-2.5-flash"],
    privacyUrl: "https://openrouter.ai/privacy",
  },
  ollama: {
    id: "ollama",
    name: "Ollama (no seu computador)",
    connect: "local",
    destination: "nenhum lugar: o modelo roda neste computador",
    cost: "Grátis. Você instala o Ollama e baixa um modelo; a velocidade depende do seu computador.",
    suggestedModels: ["llama3.2", "qwen2.5", "gemma3"],
    privacyUrl: "https://ollama.com",
  },
  openai: {
    id: "openai",
    name: "OpenAI (chave de API)",
    connect: "key",
    destination: "servidores da OpenAI",
    cost: "Cobrado por uso na sua conta de API da OpenAI (separada da assinatura do ChatGPT).",
    keyUrl: "https://platform.openai.com/api-keys",
    keyHint: "sk-…",
    suggestedModels: ["gpt-5-mini", "gpt-5"],
    privacyUrl: "https://openai.com/policies/privacy-policy",
  },
  anthropic: {
    id: "anthropic",
    name: "Anthropic Claude (chave de API)",
    connect: "key",
    destination: "servidores da Anthropic",
    cost: "Cobrado por uso na sua conta do Console da Anthropic (separada da assinatura do Claude).",
    keyUrl: "https://console.anthropic.com/settings/keys",
    keyHint: "sk-ant-…",
    suggestedModels: ["claude-sonnet-4-5", "claude-haiku-4-5"],
    privacyUrl: "https://www.anthropic.com/legal/privacy",
  },
  gemini: {
    id: "gemini",
    name: "Google Gemini (chave de API)",
    connect: "key",
    destination: "servidores do Google",
    cost: "O Google AI Studio tem uma cota gratuita; acima dela, cobra por uso. No nível gratuito o Google pode usar o conteúdo para melhorar os produtos dele.",
    keyUrl: "https://aistudio.google.com/apikey",
    keyHint: "AIza…",
    suggestedModels: ["gemini-2.5-flash", "gemini-2.5-pro"],
    privacyUrl: "https://ai.google.dev/gemini-api/terms",
  },
};

/** Why there is no "Sign in with ChatGPT/Claude" button, said plainly in Settings. */
export const SUBSCRIPTION_NOTE =
  "Assinaturas como ChatGPT Plus ou Claude Pro não podem ser usadas por outros aplicativos: a OpenAI ainda não liberou o login com ChatGPT para apps e a Anthropic não permite. Pelo OpenRouter você entra com um clique e usa modelos da OpenAI, Anthropic, Google e outros.";
