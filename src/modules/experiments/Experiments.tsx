import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FlaskConical, Plus } from "lucide-react";
import { qk } from "@/app/queries";
import { navigate, useRoute } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { PlatformMark } from "@/components/ui/Glyph";
import { PageHeader } from "@/layouts/PageHeader";
import { cn } from "@/lib/cn";
import { zonedDate } from "@/lib/zoned";
import {
  EXPERIMENT_STATUS_LABEL,
  headline,
  listExperiments,
  readExperiment,
  VARIABLE_LABEL,
  VARIABLES,
  VERDICT_LABEL,
  type Experiment,
  type ExperimentStatus,
  type Variable,
} from "@/services/repos/experiments";
import { ExperimentDialog } from "./ExperimentDialog";
import { ExperimentView } from "./ExperimentView";

/** Flask outline while planned, filling up as the test runs, lit when concluded. */
export function ExperimentGlyph({ status, size = 14 }: { status: ExperimentStatus; size?: number }) {
  const c = size / 2;
  const r = size / 2 - 1.5;
  switch (status) {
    case "concluded":
      return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
          <circle cx={c} cy={c} r={r} fill="var(--color-tally)" />
        </svg>
      );
    case "running":
      return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
          <circle cx={c} cy={c} r={r} fill="none" stroke="var(--color-tally)" strokeWidth="1.5" />
          <path d={`M${c - r} ${c}a${r} ${r} 0 0 0 ${2 * r} 0z`} fill="var(--color-tally)" />
        </svg>
      );
    case "cancelled":
      return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
          <circle cx={c} cy={c} r={r} fill="none" stroke="var(--color-ink-faint)" strokeWidth="1.5" />
          <path d={`M${c - 2.4} ${c + 2.4}l4.8-4.8`} stroke="var(--color-ink-faint)" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
          <circle cx={c} cy={c} r={r} fill="none" stroke="var(--color-ink-muted)" strokeWidth="1.5" strokeDasharray="2 2" />
        </svg>
      );
  }
}

function Row({ e, today }: { e: Experiment; today: string }) {
  const line = e.status === "concluded" && e.verdict ? VERDICT_LABEL[e.verdict] : headline(readExperiment(e, today));
  return (
    <li>
      <button
        type="button"
        onClick={() => navigate({ module: "experiments", item: e.id })}
        className="grid h-10 w-full grid-cols-[18px_minmax(0,1fr)_130px_minmax(0,260px)] items-center gap-3 rounded-ctl px-2 text-left text-sm hover:bg-hover max-md:flex max-md:h-auto max-md:flex-wrap max-md:items-center max-md:gap-x-3 max-md:gap-y-0.5 max-md:py-2"
      >
        <ExperimentGlyph status={e.status} />
        <span className="flex min-w-0 items-center gap-2 max-md:w-[calc(100%-30px)]">
          <span className="truncate">{e.title}</span>
          {e.platform && <PlatformMark platform={e.platform} muted />}
        </span>
        <span className="text-xs text-ink-muted max-md:ml-[30px]">{VARIABLE_LABEL[e.variable]}</span>
        <span className="truncate text-xs text-ink-faint max-md:max-w-full">{line ?? EXPERIMENT_STATUS_LABEL[e.status]}</span>
      </button>
    </li>
  );
}

function Learnings({ list }: { list: Experiment[] }) {
  const concluded = list.filter((e) => e.status === "concluded" && e.verdict);
  if (!concluded.length) return null;
  const byVariable = VARIABLES.map((v) => [v, concluded.filter((e) => e.variable === v)] as const).filter(([, l]) => l.length);
  return (
    <section aria-labelledby="exp-learn">
      <h2 id="exp-learn" className="mb-1 text-sm font-semibold">
        Aprendizados
      </h2>
      <p className="mb-3 text-xs text-ink-faint">Suas conclusões, agrupadas pelo que foi testado. Cada uma vale para o contexto em que foi medida.</p>
      <div className="space-y-4">
        {byVariable.map(([v, l]) => (
          <div key={v}>
            <h3 className="text-xs text-ink-muted">{VARIABLE_LABEL[v]}</h3>
            <ul className="mt-1 space-y-1.5">
              {l.map((e) => (
                <li key={e.id} className="border-l-2 border-tally/60 pl-3">
                  <button type="button" className="text-sm hover:underline" onClick={() => navigate({ module: "experiments", item: e.id })}>
                    {e.title}
                  </button>
                  <p className="text-xs text-ink-muted">
                    {VERDICT_LABEL[e.verdict!]}
                    {e.conclusion ? ` — ${e.conclusion}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function List({ onNew }: { onNew: () => void }) {
  const { session } = useApp();
  const q = useQuery({ queryKey: [...qk.experiments, "list"], queryFn: () => listExperiments(session), staleTime: 0 });
  const [variable, setVariable] = useState<Variable | null>(null);
  const today = zonedDate(session.now(), session.tz());
  if (q.isLoading) return null;
  const all = q.data ?? [];
  if (!all.length) {
    return (
      <div className="max-w-[560px] px-8 py-12">
        <FlaskConical size={22} className="text-tally" />
        <h2 className="condensed mt-3 text-[20px] font-semibold">Teste uma coisa de cada vez</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          Escreva a hipótese, escolha o que muda entre dois conteúdos (gancho, título, capa, duração, formato ou horário) e decida antes o que
          medir. Depois registre os números que as plataformas mostram.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          A leitura é cautelosa: um par de conteúdos mostra uma direção, não uma prova, e o IMUNIXX nunca estima um número que você não digitou.
        </p>
        <Button variant="primary" className="mt-5" icon={<Plus size={14} />} onClick={onNew}>
          Novo experimento
        </Button>
      </div>
    );
  }
  const list = variable ? all.filter((e) => e.variable === variable) : all;
  const groups: [string, Experiment[]][] = [
    ["Em andamento", list.filter((e) => e.status === "running")],
    ["Planejados", list.filter((e) => e.status === "planned")],
    ["Concluídos", list.filter((e) => e.status === "concluded")],
    ["Cancelados", list.filter((e) => e.status === "cancelled")],
  ];
  const used = VARIABLES.filter((v) => all.some((e) => e.variable === v));
  return (
    <div className="max-w-[920px] space-y-8 px-6 py-5">
      {used.length > 1 && (
        <div role="radiogroup" aria-label="Filtrar pelo que foi testado" className="flex flex-wrap gap-1">
          {[null, ...used].map((v) => (
            <button
              key={v ?? "all"}
              type="button"
              role="radio"
              aria-checked={variable === v}
              onClick={() => setVariable(v)}
              className={cn(
                "h-[26px] rounded-[4px] border px-2 text-xs",
                variable === v ? "border-tally/60 text-ink" : "border-line text-ink-muted hover:text-ink",
              )}
            >
              {v ? VARIABLE_LABEL[v] : "Todos"}
            </button>
          ))}
        </div>
      )}
      {groups
        .filter(([, l]) => l.length)
        .map(([label, l]) => (
          <section key={label}>
            <h2 className="mb-1 text-sm font-semibold">
              {label} <span className="font-normal text-ink-faint">{l.length}</span>
            </h2>
            <ul className="space-y-px">
              {l.map((e) => (
                <Row key={e.id} e={e} today={today} />
              ))}
            </ul>
          </section>
        ))}
      <Learnings list={list} />
    </div>
  );
}

export function Experiments() {
  const route = useRoute();
  const [creating, setCreating] = useState(false);
  if (route.item) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <ExperimentView key={route.item} id={route.item} />
      </div>
    );
  }
  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader title="Experiments">
        <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setCreating(true)}>
          Novo experimento
        </Button>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <List onNew={() => setCreating(true)} />
      </div>
      <ExperimentDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}
