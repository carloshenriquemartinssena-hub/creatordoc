import { useSyncExternalStore } from "react";
import { ANDROID_APK_URL } from "@/app/links";
import { isAndroidApp, isDesktop, native, openExternal } from "./native";

/**
 * App updates (class C: free GitHub Releases, ADR 0006). The check asks the
 * public installers repository for latest.json; the installer is verified
 * against the public key built into the app before it runs. Nothing about the
 * user is sent beyond an ordinary download request.
 */
export type UpdateState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "current"; checkedAt: number }
  | { status: "available"; version: string; notes: string; date: string | null }
  | { status: "installing"; progress: number | null; step: "backup" | "download" | "install" }
  | { status: "error"; message: string };

type Pending = Awaited<ReturnType<typeof import("@tauri-apps/plugin-updater").check>>;

let state: UpdateState = { status: "idle" };
let pending: Pending = null;
const listeners = new Set<() => void>();

function set(next: UpdateState) {
  state = next;
  listeners.forEach((l) => l());
}

export function currentUpdateState(): UpdateState {
  return state;
}

export function useUpdateState(): UpdateState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

// A Microsoft Store copy is updated by the Store; the app never replaces itself
// there (Store policy, ADR 0007). Set once at start from the native status.
let managedByStore = false;
export function setUpdatesManagedByStore(value: boolean): void {
  managedByStore = value;
}
export function updatesManagedByStore(): boolean {
  return managedByStore;
}

const offline = (e: unknown) => /network|dns|connect|timed? ?out|offline|error sending request/i.test(String(e));

/** "0.10.0" > "0.9.2": compares numbers, not text. */
export function isNewer(candidate: string, current: string): boolean {
  const parse = (v: string) => v.replace(/^v/, "").split(/[.+-]/).slice(0, 3).map((n) => Number.parseInt(n, 10) || 0);
  const a = parse(candidate);
  const b = parse(current);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i]! > b[i]!;
  return false;
}

/** Asks for a newer version. Quiet (no error state) when `silent` and offline. */
export async function checkForUpdates({ silent = false } = {}): Promise<void> {
  if (!isDesktop || managedByStore || state.status === "checking" || state.status === "installing") return;
  set({ status: "checking" });
  try {
    if (isAndroidApp) {
      // No installer inside the app on Android: read latest.json and offer the APK.
      const [latest, status] = await Promise.all([
        native.call<{ version: string; notes: string; date: string | null }>("update_latest"),
        native.appStatus(),
      ]);
      if (isNewer(latest.version, status.appVersion)) set({ status: "available", version: latest.version, notes: latest.notes, date: latest.date });
      else set({ status: "current", checkedAt: Date.now() });
      return;
    }
    const { check } = await import("@tauri-apps/plugin-updater");
    pending = await check({ timeout: 15_000 });
    if (pending) {
      set({ status: "available", version: pending.version, notes: pending.body ?? "", date: pending.date ?? null });
    } else {
      set({ status: "current", checkedAt: Date.now() });
    }
  } catch (e) {
    console.warn("update check failed:", e);
    if (silent) return set({ status: "idle" });
    set({
      status: "error",
      message: offline(e)
        ? "Sem conexão com o GitHub agora. Tente de novo mais tarde."
        : "Não foi possível consultar as versões publicadas agora. Tente de novo mais tarde.",
    });
  }
}

/**
 * Backs up the database, downloads and verifies the signed installer, then
 * restarts into the new version. The new version runs its own migrations,
 * which back up again before touching anything.
 */
export async function installUpdate(): Promise<void> {
  if (isAndroidApp) {
    // A backup first, then the browser downloads the APK; installing it over this
    // copy keeps the data (same signature). The download notification opens it.
    try {
      await native.backupCreate();
    } catch (e) {
      console.warn("backup before update failed:", e);
    }
    openExternal(ANDROID_APK_URL);
    return;
  }
  if (!pending) return;
  try {
    set({ status: "installing", progress: null, step: "backup" });
    await native.backupCreate();
    let total = 0;
    let received = 0;
    set({ status: "installing", progress: 0, step: "download" });
    await pending.downloadAndInstall((ev) => {
      if (ev.event === "Started") total = ev.data.contentLength ?? 0;
      if (ev.event === "Progress") {
        received += ev.data.chunkLength;
        set({ status: "installing", progress: total ? received / total : null, step: "download" });
      }
      if (ev.event === "Finished") set({ status: "installing", progress: 1, step: "install" });
    });
    const { relaunch } = await import("@tauri-apps/plugin-process");
    await relaunch();
  } catch (e) {
    console.warn("update install failed:", e);
    set({ status: "error", message: "A atualização não foi instalada e seus dados não mudaram. Tente de novo mais tarde." });
  }
}
