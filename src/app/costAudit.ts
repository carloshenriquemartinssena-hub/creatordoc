import { COST_CLASS_LABEL, type FeatureDef } from "./features";

/**
 * The technical cost report every release carries (docs/SPEC-EXPANSION.md
 * §15.9). Generated from the feature registry and the dependency manifests so
 * it cannot drift from the code: a test fails when docs/COST-AUDIT.md is stale,
 * and `pnpm audit:cost` rewrites it.
 */
export interface Dependencies {
  npm: string[];
  cargo: string[];
}

const list = (items: string[], empty: string) => (items.length ? items.map((i) => `- ${i}`).join("\n") : `- ${empty}`);
const classes = (f: FeatureDef) => f.costClasses.map((c) => `${c} (${COST_CLASS_LABEL[c]})`).join(" + ");
const state = (f: FeatureDef) => (f.released ? "liberado" : "desativado");
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function buildCostAudit(features: readonly FeatureDef[], deps: Dependencies, appVersion: string): string {
  const developer = features.filter((f) => f.costClasses.includes("D"));
  const external = features.filter((f) => f.services.length > 0);
  const user = features.filter((f) => f.userCharges);
  const auth = features.filter((f) => f.id.endsWith("_connect") || f.requires.includes("platform_account"));
  const disabled = features.filter((f) => !f.released);
  const releasedDev = developer.filter((f) => f.released);

  return `# Auditoria de custo — CreatorDoc ${appVersion}

> Gerado por \`pnpm audit:cost\` a partir de \`src/app/features.ts\`, \`package.json\` e
> \`src-tauri/Cargo.toml\`. Não edite à mão: um teste falha se este arquivo
> ficar diferente do código. Regras em \`docs/SPEC-EXPANSION.md\` §15.

## Resumo

- Recursos registrados: ${features.length} (${count(features.length - disabled.length, "liberado", "liberados")}, ${count(disabled.length, "desativado", "desativados")}).
- **Pode gerar cobrança ao desenvolvedor?** ${
    releasedDev.length
      ? `Sim, em recursos liberados: ${releasedDev.map((f) => f.name).join(", ")}.`
      : "Não. Nenhum recurso liberado depende de infraestrutura do desenvolvedor."
  }
- **Pode gerar cobrança ao usuário?** ${
    user.some((f) => f.released)
      ? `Só por escolha dele, em: ${user.filter((f) => f.released).map((f) => f.name).join(", ")}.`
      : "Não nos recursos liberados."
  }
- Despesa recorrente obrigatória do desenvolvedor: nenhuma.

## Recursos

| Recurso | Etapa | Classe | Estado | Serviços externos |
|---|---|---|---|---|
${features
  .map((f) => `| ${f.name} | ${f.stage} | ${classes(f)} | ${state(f)} | ${f.services.join("; ") || "—"} |`)
  .join("\n")}

## Serviços do desenvolvedor (classe D)

${
  developer.length
    ? developer
        .map(
          (f) =>
            `- **${f.name}** (${state(f)}): ${f.services.join("; ")}.\n  Custo: ${f.developerCharges ?? "não informado"}.\n  Autorização: ${f.authorization ?? "**ausente — não pode ser liberado**"}.`,
        )
        .join("\n")
    : "- Nenhum."
}

## Hospedagem e armazenamento

- Dados do usuário: SQLite local no computador dele; backups locais. Nenhum armazenamento central.
${
  developer.length
    ? "- Hospedagem do desenvolvedor: apenas o serviço de troca de token acima, que não guarda dados nem conteúdo."
    : "- Hospedagem do desenvolvedor: nenhuma."
}

## Autenticação

${list(
  auth.map((f) => `${f.name} (${state(f)}): ${f.services.join("; ")}`),
  "Nenhuma integração com conta externa.",
)}
- Credenciais e tokens ficam no cofre do sistema operacional, nunca no SQLite nem no frontend.

## Preço de APIs e cobranças ao usuário

${list(
  user.map((f) => `${f.name} (${state(f)}): ${f.userCharges}`),
  "Nenhum recurso usa serviço pago pelo usuário.",
)}
${list(
  external.filter((f) => !f.userCharges && !f.costClasses.includes("D") && f.costClasses.includes("C")).map(
    (f) => `${f.name} (${state(f)}): acesso gratuito; sujeito a cotas do provedor`,
  ),
  "Nenhuma API gratuita com cota em uso.",
)}

## Recursos desativados neste release

${list(
  disabled.map((f) => `${f.name} — liberação exige: ${f.releaseRequirements.join("; ") || "decisão do responsável"}`),
  "Nenhum.",
)}

## Dependências de terceiros

Bibliotecas de código aberto, sem licença paga. Nenhuma faz chamadas de rede por conta própria.

**Interface (npm):** ${deps.npm.join(", ")}

**Núcleo (Rust):** ${deps.cargo.join(", ")}
`;
}
