import { useSyncExternalStore } from "react";

/** App-wide dialogs that can be opened from anywhere (palette, shortcuts, buttons). */
export type GlobalDialog = "new-idea" | "log-activity" | "palette" | null;

interface State {
  dialog: GlobalDialog;
  /** Optional preset, e.g. the day picked on the heatmap. */
  date?: string;
}

let state: State = { dialog: null };
const listeners = new Set<() => void>();

export function openDialog(dialog: GlobalDialog, preset: { date?: string } = {}) {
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
