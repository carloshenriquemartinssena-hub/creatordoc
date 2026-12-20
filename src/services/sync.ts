import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { qk } from "@/app/queries";
import { isDesktop, native } from "./native";

/**
 * Sync between the user's devices through their own Google Drive
 * (docs/adr/0016-sincronizacao.md). Everything runs in the Rust core; this
 * file only talks to it.
 */
export interface SyncDevice {
  id: string;
  name: string;
  platform: string;
  lastSeenAt: number;
}

export interface SyncStatus {
  /** This build has the Google project configured. */
  available: boolean;
  enabled: boolean;
  account: string | null;
  running: boolean;
  /** Rows changed here and not sent yet. */
  pending: number;
  lastOkAt: number | null;
  error: { code: "auth" | "offline" | "other"; message: string; at: number } | null;
  /** Another device runs a newer IMUNIXX. */
  newerElsewhere: boolean;
  devices: SyncDevice[];
}

export interface SyncReport {
  applied: { rows: number; tables: string[]; merged: number };
  sent: number;
  newerElsewhere: boolean;
}

const OFF: SyncStatus = {
  available: false,
  enabled: false,
  account: null,
  running: false,
  pending: 0,
  lastOkAt: null,
  error: null,
  newerElsewhere: false,
  devices: [],
};

export const sync = {
  status: () => (isDesktop ? native.call<SyncStatus>("sync_status") : Promise.resolve(OFF)),
  connect: () => native.call<string>("sync_connect"),
  cancelConnect: () => native.call<void>("sync_cancel_connect"),
  disconnect: () => native.call<void>("sync_disconnect"),
  now: () => native.call<SyncReport | null>("sync_now"),
  kick: () => (isDesktop ? native.call<void>("sync_kick") : Promise.resolve()),
};

/**
 * Keeps the screens current while sync runs: rows that arrived from another
 * device refresh every view, and coming back to the app asks for a round.
 */
export function useSyncBridge() {
  const qc = useQueryClient();
  useEffect(() => {
    if (!isDesktop) return;
    let stop = false;
    const unlisten: (() => void)[] = [];
    void import("@tauri-apps/api/event").then(async ({ listen }) => {
      const a = await listen("sync-changed", () => void qc.invalidateQueries());
      const b = await listen("sync-status", () => void qc.invalidateQueries({ queryKey: qk.sync }));
      if (stop) {
        a();
        b();
      } else unlisten.push(a, b);
    });
    let last = 0;
    const back = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 30_000) return;
      last = Date.now();
      void sync.kick().catch(() => {});
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      stop = true;
      unlisten.forEach((u) => u());
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [qc]);
}
