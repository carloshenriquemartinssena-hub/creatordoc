import { useQueryClient } from "@tanstack/react-query";

/** Query keys. Writes invalidate by domain so every view stays truthful. */
export const qk = {
  ideas: ["ideas"] as const,
  content: ["content"] as const,
  activities: ["activities"] as const,
  stats: ["stats"] as const,
  settings: ["settings"] as const,
  backups: ["backups"] as const,
  profile: ["profile"] as const,
  productivity: ["productivity"] as const,
  preflight: ["preflight"] as const,
  strategy: ["strategy"] as const,
  experiments: ["experiments"] as const,
  ai: ["ai"] as const,
  license: ["license"] as const,
  assets: ["assets"] as const,
  templates: ["templates"] as const,
  carousels: ["carousels"] as const,
  publisher: ["publisher"] as const,
  analytics: ["analytics"] as const,
  sync: ["sync"] as const,
  tiktok: ["tiktok"] as const,
  assistant: ["assistant"] as const,
  desflopa: ["desflopa"] as const,
};

type Domain = keyof typeof qk;

/** Views built on top of cards and ideas: they go stale with them. */
const DEPENDENTS: Partial<Record<Domain, Domain[]>> = {
  content: ["strategy", "preflight", "experiments", "assets", "carousels", "publisher", "analytics", "stats"],
  ideas: ["strategy", "preflight", "stats"],
  profile: ["strategy", "preflight", "stats"],
  preflight: ["stats"],
};

export function useInvalidate() {
  const qc = useQueryClient();
  return (...keys: Domain[]) => {
    const all = new Set<Domain>(keys);
    for (const k of keys) for (const d of DEPENDENTS[k] ?? []) all.add(d);
    return Promise.all([...all].map((k) => qc.invalidateQueries({ queryKey: qk[k] })));
  };
}
