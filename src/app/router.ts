import { useSyncExternalStore } from "react";
import type { ModuleId } from "./modules";

export interface Route {
  module: ModuleId;
  /** Optional selection inside the module, e.g. an idea id. */
  item?: string;
}

// Hash-based so a reload (or a crash restart) returns to the same place.
function parse(): Route {
  const [module, item] = window.location.hash.replace(/^#\/?/, "").split("/");
  return { module: (module || "overview") as ModuleId, item: item ? decodeURIComponent(item) : undefined };
}

let current = typeof window !== "undefined" ? parse() : { module: "overview" as ModuleId };
const listeners = new Set<() => void>();

if (typeof window !== "undefined") {
  window.addEventListener("hashchange", () => {
    current = parse();
    listeners.forEach((l) => l());
  });
}

export function navigate(route: Route) {
  const hash = `#/${route.module}${route.item ? `/${encodeURIComponent(route.item)}` : ""}`;
  if (window.location.hash !== hash) window.location.hash = hash;
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
