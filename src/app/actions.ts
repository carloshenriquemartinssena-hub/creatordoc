import type { Stage } from "@/services/repos/content";
import { useSyncExternalStore } from "react";

/** App-wide dialogs that can be opened from anywhere (palette, shortcuts, buttons). */
export type GlobalDialog = "new-idea" | "new-content" | "quick-create" | "log-activity" | "log-session" | "palette" | "donate" | null;

export interface DialogPreset {
  /** Day picked on the heatmap or the calendar (YYYY-MM-DD). */
  date?: string;
  /** Time picked on the calendar's time grid, minutes since midnight. */
  minutes?: number;
  /** Board column the content should start in. */
  stage?: Stage;
  /** Content a work session is for. */
  contentId?: string;
}

interface State extends DialogPreset {
  dialog: GlobalDialog;
}

let state: State = { dialog: null };
const listeners = new Set<() => void>();

export function openDialog(dialog: GlobalDialog, preset: DialogPreset = {}) {
  state = { dialog, ...preset };
  listeners.forEach((l) => l());
}

export function useDialogState(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
