/**
 * Case- and accent-insensitive folding used by search ("Áudio" ≈ "audio").
 * Must match `fold` in src-tauri/src/database/mod.rs, which registers the
 * same SQL function on the desktop connection.
 */
export function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
