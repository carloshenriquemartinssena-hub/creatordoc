import { isAndroidApp, isDesktop, native } from "./native";

/**
 * TikTok (docs/adr/0017-tiktok.md). On the computer: the person connects
 * their own TikTok account and IMUNIXX sends a video to that account's TikTok
 * inbox as a draft, to be finished and posted in the TikTok app. On the phone:
 * the video goes to the TikTok app through Android's share sheet, no login.
 * Everything that talks to TikTok runs in the Rust core.
 */
export interface TikTokStatus {
  /** This build has the IMUNIXX app on TikTok configured (computer only). */
  available: boolean;
  connected: boolean;
  displayName: string;
  /** The profile photo as a data URL, read by the core (empty when there is none). */
  avatar: string;
  /** The account allowed sending videos to its inbox. */
  canUpload: boolean;
  /** While TikTok reviews the app, only its registered test accounts can connect. */
  sandbox: boolean;
}

export type DraftState = { state: "processing" } | { state: "inbox" } | { state: "posted" };

export interface UploadProgress {
  sent: number;
  total: number;
  stage: "sending" | "processing";
}

const OFF: TikTokStatus = { available: false, connected: false, displayName: "", avatar: "", canUpload: false, sandbox: false };

/** The computer app talks to TikTok's API; the phone hands the file to the TikTok app. */
export const tiktokApi = isDesktop && !isAndroidApp;

/** What the connection asks of TikTok, said before connecting (no hidden traffic). */
export const TIKTOK_SCOPES = [
  { scope: "user.info.basic", text: "ler o nome e a foto do seu perfil, para mostrar qual conta está conectada" },
  { scope: "video.upload", text: "enviar vídeos que você escolher para a caixa de entrada (rascunhos) do seu TikTok" },
] as const;

export const tiktok = {
  status: () => (tiktokApi ? native.call<TikTokStatus>("tiktok_status") : Promise.resolve(OFF)),
  connect: () => native.call<string>("tiktok_connect"),
  cancelConnect: () => native.call<void>("tiktok_cancel_connect"),
  disconnect: () => native.call<void>("tiktok_disconnect"),
  upload: (path: string) => native.call<DraftState>("tiktok_upload", { path }),
  /** Progress of the upload under way; returns the function that stops listening. */
  async onProgress(fn: (p: UploadProgress) => void): Promise<() => void> {
    const { listen } = await import("@tauri-apps/api/event");
    return listen<UploadProgress>("tiktok:upload", (e) => fn(e.payload));
  },
};
