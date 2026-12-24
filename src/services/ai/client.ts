import { DbError } from "../db/types";
import { isDesktop, native } from "../native";
import type { AiProvider } from "./providers";

export interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AiRequest {
  provider: AiProvider;
  model: string;
  system: string;
  messages: AiMessage[];
  maxTokens?: number;
  temperature?: number;
  json?: boolean;
}

export interface AiCompletion {
  text: string;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface AiModel {
  id: string;
  name: string;
  free: boolean;
}

export interface AiStatus {
  connected: Partial<Record<AiProvider, boolean>>;
  vaultError: string | null;
}

/** The calls the app makes; the desktop core implements them (src-tauri/src/commands/ai.rs). */
export interface AiTransport {
  status(): Promise<AiStatus>;
  saveKey(provider: AiProvider, key: string): Promise<void>;
  removeKey(provider: AiProvider): Promise<void>;
  connectOpenRouter(): Promise<void>;
  cancelConnect(): Promise<void>;
  ollama(): Promise<{ running: boolean; models: AiModel[] }>;
  models(provider: AiProvider): Promise<AiModel[]>;
  complete(request: AiRequest): Promise<AiCompletion>;
}

export class AiUnavailableError extends Error {
  constructor() {
    super("As conexões de IA funcionam no aplicativo (computador ou celular). Aqui, use o app da sua IA.");
  }
}

const desktop: AiTransport = {
  status: () => native.call<AiStatus>("ai_status"),
  saveKey: (provider, key) => native.call("ai_save_key", { provider, key }),
  removeKey: (provider) => native.call("ai_remove_key", { provider }),
  connectOpenRouter: () => native.call("ai_connect_openrouter"),
  cancelConnect: () => native.call("ai_cancel_connect"),
  ollama: () => native.call("ai_ollama_status"),
  models: (provider) => native.call("ai_models", { provider }),
  complete: (request) => native.call("ai_complete", { request }),
};

const unavailable = (): Promise<never> => Promise.reject(new AiUnavailableError());
const none: AiTransport = {
  status: async () => ({ connected: {}, vaultError: null }),
  saveKey: unavailable,
  removeKey: unavailable,
  connectOpenRouter: unavailable,
  cancelConnect: async () => {},
  ollama: async () => ({ running: false, models: [] }),
  models: unavailable,
  complete: unavailable,
};

// The computer keeps keys in the OS vault; Android in the Keystore (VaultPlugin.kt).
const nativeAi = isDesktop;
let transport: AiTransport = nativeAi ? desktop : none;

export function ai(): AiTransport {
  return transport;
}

/** True when this runtime can talk to an AI directly (the app, on the computer or the phone). */
export function aiSupported(): boolean {
  return transport !== none;
}

/** Tests only. */
export function setAiTransport(t: AiTransport | null) {
  transport = t ?? (nativeAi ? desktop : none);
}

export function aiErrorMessage(e: unknown): string {
  if (e instanceof DbError) return e.code === "invalid" ? e.message.replace(/^Dados inválidos:\s*/, "") : e.message;
  if (e instanceof Error) return e.message;
  return String(e);
}
