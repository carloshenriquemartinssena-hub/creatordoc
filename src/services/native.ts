import { invoke } from "@tauri-apps/api/core";
import { DbError } from "./db/types";

/** True inside the desktop app; false in the browser preview and tests. */
export const isDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
/**
 * True in the Android app (also counts as `isDesktop`, which means "the native
 * app"). There: no updater (new APKs come from GitHub), no AI connections yet,
 * files are content addresses from the Android picker (src-tauri/src/media),
 * images the app makes go to the gallery and data exports to Downloads/IMUNIXX
 * (docs/ANDROID.md).
 */
export const isAndroidApp = isDesktop && typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

export type BackupKind = "manual" | "auto" | "pre_migration" | "pre_restore";

export interface BackupInfo {
  fileName: string;
  path: string;
  kind: BackupKind;
  createdAt: number;
  sizeBytes: number;
  summary: { ideas: number; contents: number; activities: number } | null;
}

export function describeBackup(b: BackupInfo): string {
  if (!b.summary) return "Conteúdo ilegível";
  const { ideas, contents, activities } = b.summary;
  const parts = [
    `${ideas} ${ideas === 1 ? "ideia" : "ideias"}`,
    ...(contents ? [`${contents} ${contents === 1 ? "conteúdo" : "conteúdos"}`] : []),
    `${activities} ${activities === 1 ? "atividade" : "atividades"}`,
  ];
  return parts.join(" · ");
}

export interface VerifyReport {
  ok: boolean;
  schemaVersion: number;
  message: string;
}

export interface RestoreReport {
  restoredFrom: string;
  safetyBackup: BackupInfo | null;
  migrationsApplied: number;
}

export interface FileInfo {
  exists: boolean;
  isFile: boolean;
  sizeBytes: number;
  modifiedAt: number | null;
  /** The file's own name when the path does not say it (a phone's content address). */
  name?: string | null;
}

/** What the Android picker may show. */
type PhonePick = "image" | "video" | "any";

async function phonePick(kind: PhonePick, multiple: boolean): Promise<string[]> {
  return call<string[]>("media_pick", { kind, multiple });
}

export interface AppStatus {
  appVersion: string;
  sqliteVersion: string;
  os: string;
  /** "store": installed by the Microsoft Store, which delivers the updates. */
  distribution: "direct" | "store";
  /** First start after the rename: the CreatorDoc data was copied (ADR 0008). */
  legacyDataImported: boolean;
  database: {
    ready: boolean;
    error: string | null;
    dbPath: string;
    dataDir: string;
    backupsDir: string;
    schemaVersion: number;
  };
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    if (e && typeof e === "object" && "code" in e) {
      const err = e as { code: string; message: string };
      throw new DbError(err.code, err.message);
    }
    throw new DbError("other", String(e));
  }
}

/** Typed wrappers for src-tauri/src/commands. Desktop only. */
export const native = {
  /** Raw command call, for services that type their own commands (AI). */
  call,
  appStatus: () => call<AppStatus>("app_status"),
  backupCreate: () => call<BackupInfo>("backup_create"),
  backupList: () => call<BackupInfo[]>("backup_list"),
  backupVerify: (path: string) => call<VerifyReport>("backup_verify", { path }),
  backupRestore: (path: string) => call<RestoreReport>("backup_restore", { path }),
  exportWriteFile: (path: string, contents: string) => call<void>("export_write_file", { path, contents }),
  /** Android: writes to Downloads/IMUNIXX and returns the full path. */
  exportToDownloads: (fileName: string, contents: string) => call<string>("export_to_downloads", { fileName, contents }),
  fileInfo: (path: string) => call<FileInfo>("file_info", { path }),
  /** An image of the user's (carousel slide) as a data URL; the file stays where it is. */
  readImageDataUrl: (path: string) => call<string>("read_image_data_url", { path }),
  /** PNGs into a new folder inside `dir` (computer) or the gallery album IMUNIXX (phone, dir null). */
  exportImages: (dir: string | null, folder: string, files: { name: string; data: string }[]) =>
    call<string>("export_images", { dir, folder, files }),
  async pickImage(): Promise<string | null> {
    if (isAndroidApp) return (await phonePick("image", false))[0] ?? null;
    const { open } = await import("@tauri-apps/plugin-dialog");
    const picked = await open({ multiple: false, directory: false, filters: [{ name: "Imagens", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }] });
    return typeof picked === "string" ? picked : null;
  },
  async pickFolder(): Promise<string | null> {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const picked = await open({ multiple: false, directory: true });
    return typeof picked === "string" ? picked : null;
  },
  /** The finished video (Quick creation); only its path is stored. */
  async pickVideo(): Promise<string | null> {
    if (isAndroidApp) return (await phonePick("video", false))[0] ?? null;
    const { open } = await import("@tauri-apps/plugin-dialog");
    const picked = await open({
      multiple: false,
      directory: false,
      filters: [
        { name: "Vídeos", extensions: ["mp4", "mov", "webm", "m4v", "avi", "mkv", "mpeg", "mpg", "wmv", "flv", "3gp"] },
        { name: "Todos os arquivos", extensions: ["*"] },
      ],
    });
    return typeof picked === "string" ? picked : null;
  },
  /** Any file the user wants to link to a content item; only its path is stored. */
  async pickAnyFile(): Promise<string | null> {
    if (isAndroidApp) return (await phonePick("any", false))[0] ?? null;
    const { open } = await import("@tauri-apps/plugin-dialog");
    const picked = await open({ multiple: false, directory: false });
    return typeof picked === "string" ? picked : null;
  },
  /** Files for the Asset Manager; only their paths are stored. */
  async pickFiles(): Promise<string[]> {
    if (isAndroidApp) return phonePick("any", true);
    const { open } = await import("@tauri-apps/plugin-dialog");
    const picked = await open({ multiple: true, directory: false });
    if (!picked) return [];
    return Array.isArray(picked) ? picked : [picked];
  },
  async pickBackupFile(): Promise<string | null> {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const picked = await open({
      multiple: false,
      directory: false,
      filters: [{ name: "Backup do IMUNIXX", extensions: ["sqlite3", "sqlite", "db"] }],
    });
    return typeof picked === "string" ? picked : null;
  },
  async pickSavePath(defaultName: string, ext: "json" | "csv"): Promise<string | null> {
    const { save } = await import("@tauri-apps/plugin-dialog");
    return save({ defaultPath: defaultName, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
  },
  /** Shows the file in its folder; on the phone, opens it in the app the person picks. */
  async revealInFolder(stored: string): Promise<void> {
    // A file that came from another device (sync with files) is opened from its copy here.
    const path = await call<string>("file_resolve", { path: stored }).catch(() => stored);
    if (path.startsWith("content://")) return call<void>("media_open", { path });
    const { revealItemInDir } = await import("@tauri-apps/plugin-opener");
    await revealItemInDir(path);
  },
  /** Phone: hands the file to the TikTok app, or to the share sheet. */
  share: (path: string, target: "tiktok" | "any") => call<void>("media_share", { path, target }),
  async openUrl(url: string): Promise<void> {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  },
};

/**
 * Opens a web link in the system browser. The core opens it (command
 * `open_link`), so it never depends on the frontend opener scope. If the
 * system refuses, the link is copied and the person is told, never silence.
 */
export function openExternal(url: string): void {
  if (!/^(https?:\/\/|mailto:)/i.test(url)) return;
  if (!isDesktop) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  call<void>("open_link", { url }).catch(async (e) => {
    console.warn("could not open link:", e);
    let copied = false;
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch {
      /* clipboard refused too */
    }
    const { toast } = await import("@/components/ui/Toast");
    toast.error(copied ? "Não deu para abrir o navegador. O link foi copiado: cole no navegador." : `Não deu para abrir o link: ${url}`);
  });
}

export const BACKUP_KIND_LABEL: Record<BackupKind, string> = {
  manual: "Manual",
  auto: "Automático",
  pre_migration: "Antes de atualizar",
  pre_restore: "Antes de restaurar",
};
