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
};

export function useInvalidate() {
  const qc = useQueryClient();
  return (...keys: (keyof typeof qk)[]) =>
    Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: qk[k] })));
}
