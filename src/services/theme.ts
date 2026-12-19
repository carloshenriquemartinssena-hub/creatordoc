/**
 * Light or dark interface (Settings → Geral → Aparência). The choice lives in
 * user_settings; a copy in localStorage lets the next start paint the right
 * colors before the database opens, so there is no flash of the wrong theme.
 */
export type ThemePref = "dark" | "light" | "system";
export type Theme = "dark" | "light";

const MIRROR = "imunixx.theme";
const LIGHT_QUERY = "(prefers-color-scheme: light)";

export function resolveTheme(pref: ThemePref, systemPrefersLight: boolean): Theme {
  if (pref === "system") return systemPrefersLight ? "light" : "dark";
  return pref;
}

function systemLight(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.(LIGHT_QUERY).matches;
}

export function applyTheme(pref: ThemePref): void {
  const theme = resolveTheme(pref, systemLight());
  const root = document.documentElement;
  if (theme === "light") root.dataset.theme = "light";
  else delete root.dataset.theme;
  try {
    localStorage.setItem(MIRROR, pref);
  } catch {
    // Private mode or storage full: the theme still applies for this session.
  }
}

/** The last choice seen on this computer, before settings load. */
export function mirroredTheme(): ThemePref {
  try {
    const v = localStorage.getItem(MIRROR);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {
    // ignore
  }
  return "dark";
}

/** Follows the system when the choice is "system"; returns the unsubscribe. */
export function followSystem(pref: ThemePref): () => void {
  if (pref !== "system" || !window.matchMedia) return () => {};
  const mq = window.matchMedia(LIGHT_QUERY);
  const on = () => applyTheme(pref);
  mq.addEventListener("change", on);
  return () => mq.removeEventListener("change", on);
}
