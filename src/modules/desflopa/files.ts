import { useSyncExternalStore } from "react";

/**
 * Video files the person opened in this session, kept only in memory so the
 * Autópsia can play them and jump to a moment. They are never saved: after
 * restarting the app, the person opens the file again to watch it.
 */
const files = new Map<string, { file: File; url: string }>();
const listeners = new Set<() => void>();

export function rememberVideo(id: string, file: File) {
  const old = files.get(id);
  if (old) URL.revokeObjectURL(old.url);
  files.set(id, { file, url: URL.createObjectURL(file) });
  listeners.forEach((l) => l());
}

export function useVideoUrl(id: string): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => files.get(id)?.url ?? null,
  );
}
