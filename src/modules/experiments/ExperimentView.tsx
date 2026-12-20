import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Pencil, Trash2, X } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { AutoTextarea, Input, Label } from "@/components/ui/Field";
import { PlatformMark } from "@/components/ui/Glyph";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { zonedDate } from "@/lib/zoned";
import { DateField } from "@/modules/content/fields";
import {
  addResult,
  ARM_LABEL,
  ARMS,
  cancelExperiment,
  concludeExperiment,
  deleteExperiment,
  differenceLabel,
  EXPERIMENT_STATUS_LABEL,
  getExperiment,
  platformLabel,
  readExperiment,
  removeResult,
  reopenExperiment,
  reopenPlanning,
  restoreExperiment,
  restoreResult,
  startExperiment,
  VARIABLE_LABEL,
  VERDICT_LABEL,
  VERDICTS,
  type Arm,
  type ArmContent,
  type Experiment,
  type ExperimentReading,
  type Verdict,
} from "@/services/repos/experiments";
import { ExperimentDialog } from "./ExperimentDialog";
import { ExperimentGlyph } from "./Experiments";

const num = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const dayLabel = (day: string) => day.split("-").reverse().join("/");

function useWrite() {
  const invalidate = useInvalidate();
  return async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      await invalidate("experiments");
      if (ok) toast.ok(ok);
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    }
  };
}

export function ExperimentView({ id }: { id: string }) {
  const { session } = useApp();
  const q = useQuery({ queryKey: [...qk.experiments, "one", id], queryFn: () => getExperiment(session, id), staleTime: 0 });
  if (q.isLoading) return null;
  if (!q.data) {
    return (
      <div className="px-8 py-12 text-sm text-ink-muted">
        Este experimento não existe mais.
        <Button size="sm" className="ml-2" onClick={() => navigate({ module: "experiments" })}>
          Voltar
        </Button>
      </div>
    );
  }
  return <Body e={q.data} />;
}

function Body({ e }: { e: Experiment }) {
  const { session } = useApp();
  const write = useWrite();
  const [editing, setEditing] = useState(false);
  const [concluding, setConcluding] = useState(false);
  const today = zonedDate(session.now(), session.tz());
  const reading = readExperiment(e, today);

  async function remove() {
    if (!(await write(() => deleteExperiment(session, e.id)))) return;
    navigate({ module: "experiments" });
    toast.ok("Experimento excluído", {
      label: "Desfazer",
      run: () => void write(() => restoreExperiment(session, e.id)).then((ok) => ok && navigate({ module: "experiments", item: e.id })),
    });
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <header className="sticky top-0 z-10 flex h-12 items-center gap-2 border-b border-line bg-canvas px-4 max-md:h-auto max-md:flex-wrap max-md:gap-y-1.5 max-md:py-2">
        <IconButton label="Voltar aos experimentos" onClick={() => navigate({ module: "experiments" })}>
          <ArrowLeft size={15} />
        </IconButton>
        <ExperimentGlyph status={e.status} />
        <h1 className="condensed min-w-0 truncate text-[17px] font-semibold max-md:basis-[calc(100%-76px)] max-md:grow">{e.title}</h1>
        <span className="shrink-0 text-xs text-ink-muted">{EXPERIMENT_STATUS_LABEL[e.status]}</span>
        <div className="ml-auto flex items-center gap-1">
          {e.status === "planned" && (
            <Button size="sm" variant="primary" onClick={() => void write(() => startExperiment(session, e.id), "Experimento começou")}>
              Começar
            </Button>
          )}
          {e.status === "running" && (
            <>
              {e.results.length === 0 && (
                <Button size="sm" variant="ghost" onClick={() => void write(() => reopenPlanning(session, e.id))}>
                  Voltar ao planejamento
                </Button>
              )}
              <Button size="sm" variant="primary" onClick={() => setConcluding(true)}>
                Concluir
              </Button>
            </>
          )}
          {(e.status === "concluded" || e.status === "cancelled") && (
            <Button size="sm" onClick={() => void write(() => reopenExperiment(session, e.id), "Experimento reaberto")}>
              Reabrir
            </Button>
          )}
          <Button size="sm" icon={<Pencil size={13} />} onClick={() => setEditing(true)}>
            Editar
          </Button>
          {e.status !== "cancelled" && e.status !== "concluded" && (
            <Button size="sm" variant="ghost" onClick={() => void write(() => cancelExperiment(session, e.id), "Experimento cancelado")}>
              Cancelar teste
            </Button>
          )}
          <IconButton label="Excluir experimento" onClick={() => void remove()} className="hover:text-danger">
            <Trash2 size={14} />
          </IconButton>
        </div>
      </header>

      <div className="max-w-[880px] space-y-8 px-6 py-5">
        {e.status === "concluded" && e.verdict && (
          <section className="border-l-2 border-tally pl-3">
            <p className="text-sm font-medium">{VERDICT_LABEL[e.verdict]}</p>
            {e.conclusion && <p className="mt-1 whitespace-pre-wrap text-sm text-ink-muted">{e.conclusion}</p>}
          </section>
        )}

        <Design e={e} />
        <Arms e={e} />
        <Readings e={e} reading={reading} />
        {e.status === "running" && <AddResult e={e} today={today} />}
        <History e={e} />
      </div>
      <ExperimentDialog open={editing} onClose={() => setEditing(false)} experiment={e} />
      <ConcludeDialog open={concluding} onClose={() => setConcluding(false)} e={e} reading={reading} />
    </div>
  );
}

function Design({ e }: { e: Experiment }) {
  const rows: [string, string][] = [
    ["Hipótese", e.hypothesis],
    ["Variável", `${VARIABLE_LABEL[e.variable]}${e.variableNote ? ` — ${e.variableNote}` : ""}`],
    ["Também mudou", e.otherChanges.map((v) => VARIABLE_LABEL[v]).join(", ")],
    ["Critério", e.successCriteria],
    ["Métricas", e.metrics.join(", ")],
    ["Janela", `${e.windowDays} ${e.windowDays === 1 ? "dia" : "dias"}${e.startsOn ? `, desde ${dayLabel(e.startsOn)}` : ""}`],
    ["Contexto", e.context],
  ];
  return (
    <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
      {rows
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-muted">{k}</dt>
            <dd className={cn("whitespace-pre-wrap", k === "Também mudou" && "text-danger")}>{v}</dd>
          </div>
        ))}
      <div className="contents">
        <dt className="text-ink-muted">Plataforma</dt>
        <dd className="flex items-center gap-1.5">
          {e.platform && <PlatformMark platform={e.platform} />}
          {platformLabel(e.platform)}
        </dd>
      </div>
    </dl>
  );
}

function ArmBox({ arm, content, note }: { arm: Arm; content: ArmContent | null; note: string }) {
  return (
    <div className="min-w-0">
      <h3 className="text-xs text-ink-muted">{ARM_LABEL[arm]}</h3>
      {content ? (
        <button
          type="button"
          onClick={() => navigate({ module: "production", item: content.id })}
          className={cn("mt-1 block max-w-full truncate text-left text-sm hover:underline", content.deleted && "text-ink-faint line-through")}
        >
          {content.title}
        </button>
      ) : (
        <p className="mt-1 text-sm text-ink-faint">Sem conteúdo ligado</p>
      )}
      <p className="text-xs text-ink-faint">
        {content?.deleted ? "Conteúdo excluído" : content?.publishedOn ? `Publicado em ${dayLabel(content.publishedOn)}` : content ? "Ainda não publicado" : ""}
      </p>
      {note && <p className="mt-1 whitespace-pre-wrap text-sm text-ink-muted">{note}</p>}
    </div>
  );
}

function Arms({ e }: { e: Experiment }) {
  return (
    <section className="grid grid-cols-2 gap-6 border-y border-line py-4 max-md:grid-cols-1 max-md:gap-4">
      <ArmBox arm="control" content={e.control} note={e.controlNote} />
      <ArmBox arm="variant" content={e.variant} note={e.variantNote} />
    </section>
  );
}

function Readings({ e, reading }: { e: Experiment; reading: ExperimentReading }) {
  if (e.status === "planned") {
    return (
      <p className="text-sm text-ink-muted">
        Quando os dois conteúdos estiverem prontos para ir ao ar, toque em <span className="text-ink">Começar</span>. A partir daí a hipótese e as métricas ficam
        fixas e você registra os números das plataformas.
      </p>
    );
  }
  return (
    <section aria-labelledby="exp-read">
      <h2 id="exp-read" className="mb-2 text-sm font-semibold">
        Leitura
      </h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-ink-faint">
            <th className="py-1 font-normal">Métrica</th>
            <th className="py-1 text-right font-normal">Controle</th>
            <th className="py-1 text-right font-normal">Variante</th>
            <th className="py-1 text-right font-normal">Diferença</th>
          </tr>
        </thead>
        <tbody>
          {reading.metrics.map((m) => (
            <tr key={m.metric} className="border-t border-line">
              <td className="py-1.5">{m.metric}</td>
              <td className="py-1.5 text-right tabular">{m.control ? num(m.control.value) : <span className="text-ink-faint">—</span>}</td>
              <td className="py-1.5 text-right tabular">{m.variant ? num(m.variant.value) : <span className="text-ink-faint">—</span>}</td>
              <td className="py-1.5 text-right tabular text-ink-muted">{differenceLabel(m) ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-ink-faint">Vale a medição mais recente de cada lado.</p>
      <ul className="mt-3 space-y-1.5">
        {reading.notes.map((n, i) => (
          <li key={i} className={cn("border-l-2 pl-3 text-xs leading-relaxed", n.kind === "confounded" ? "border-danger text-ink" : "border-line-strong text-ink-muted")}>
            {n.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

function AddResult({ e, today }: { e: Experiment; today: string }) {
  const { session } = useApp();
  const write = useWrite();
  const [arm, setArm] = useState<Arm>("control");
  const [metric, setMetric] = useState(e.metrics[0] ?? "");
  const [value, setValue] = useState("");
  const [day, setDay] = useState<string | null>(today);
  const [note, setNote] = useState("");

  async function submit() {
    const n = Number(value.replace(/\./g, "").replace(",", "."));
    if (!value.trim() || !Number.isFinite(n)) {
      toast.error("Digite o número que a plataforma mostra.");
      return;
    }
    const ok = await write(() => addResult(session, e.id, { arm, metric, value: n, observedOn: day ?? today, note }), "Resultado registrado");
    if (ok) {
      setValue("");
      setNote("");
    }
  }

  return (
    <section aria-labelledby="exp-add">
      <h2 id="exp-add" className="mb-2 text-sm font-semibold">
        Registrar resultado
      </h2>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(ev) => {
          ev.preventDefault();
          void submit();
        }}
      >
        <div>
          <span className="mb-1.5 block text-xs text-ink-muted">Lado</span>
          <div role="radiogroup" aria-label="Lado" className="flex rounded-ctl border border-line p-0.5">
            {ARMS.map((a) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={arm === a}
                onClick={() => setArm(a)}
                className={cn("h-[26px] rounded-[4px] px-3 text-xs", arm === a ? "bg-active text-ink" : "text-ink-muted hover:text-ink")}
              >
                {ARM_LABEL[a]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor="exp-metric" className="mb-1.5 block text-xs text-ink-muted">
            Métrica
          </label>
          <select
            id="exp-metric"
            value={metric}
            onChange={(ev) => setMetric(ev.target.value)}
            className="h-[30px] rounded-ctl border border-line-strong bg-canvas px-2 text-sm text-ink outline-none"
          >
            {e.metrics.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </div>
        <div className="w-28">
          <Label htmlFor="exp-value">Valor</Label>
          <Input id="exp-value" inputMode="decimal" value={value} onChange={(ev) => setValue(ev.target.value)} className="text-right tabular" />
        </div>
        <div>
          <span className="mb-1.5 block text-xs text-ink-muted">Medido em</span>
          <DateField value={day} onCommit={setDay} label="Data da medição" max={today} />
        </div>
        <div className="min-w-[160px] flex-1">
          <Label htmlFor="exp-note">Nota</Label>
          <Input id="exp-note" value={note} maxLength={500} onChange={(ev) => setNote(ev.target.value)} placeholder="Opcional" />
        </div>
        <Button type="submit">Registrar</Button>
      </form>
    </section>
  );
}

function History({ e }: { e: Experiment }) {
  const { session } = useApp();
  const write = useWrite();
  if (!e.results.length) return null;
  return (
    <section aria-labelledby="exp-hist">
      <h2 id="exp-hist" className="mb-2 text-sm font-semibold">
        Medições <span className="font-normal text-ink-faint">{e.results.length}</span>
      </h2>
      <ul className="space-y-px">
        {[...e.results].reverse().map((r) => (
          <li key={r.id} className="group grid h-8 grid-cols-[80px_80px_minmax(0,1fr)_100px_minmax(0,1fr)_28px] items-center gap-3 rounded-ctl px-2 text-sm hover:bg-hover max-md:h-auto max-md:grid-cols-[64px_minmax(0,1fr)_auto_28px] max-md:gap-x-2 max-md:py-1.5">
            <span className="text-xs text-ink-muted tabular">{dayLabel(r.observedOn)}</span>
            <span className="text-xs max-md:hidden">{ARM_LABEL[r.arm]}</span>
            <span className="truncate">
              <span className="text-xs text-ink-muted md:hidden">{ARM_LABEL[r.arm]} · </span>
              {r.metric}
            </span>
            <span className="text-right tabular">{num(r.value)}</span>
            <span className="truncate text-xs text-ink-faint max-md:col-span-2 max-md:col-start-2 max-md:row-start-2 max-md:empty:hidden">{r.note}</span>
            {e.status === "running" ? (
              <IconButton
                label="Remover medição"
                className="opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 focus-visible:opacity-100"
                onClick={() =>
                  void write(() => removeResult(session, r.id)).then(
                    (ok) => ok && toast.ok("Medição removida", { label: "Desfazer", run: () => void write(() => restoreResult(session, r.id)) }),
                  )
                }
              >
                <X size={13} />
              </IconButton>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ConcludeDialog({ open, onClose, e, reading }: { open: boolean; onClose: () => void; e: Experiment; reading: ExperimentReading }) {
  const { session } = useApp();
  const write = useWrite();
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [text, setText] = useState("");
  useEffect(() => {
    if (open) {
      setVerdict(null);
      setText("");
    }
  }, [open]);
  const cautions = reading.notes.filter((n) => n.kind !== "single_pair");

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Concluir experimento"
      description="A conclusão é sua. O IMUNIXX só mostra o que os números permitem e não permitem dizer."
      width={540}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            disabled={!verdict}
            onClick={() => void write(() => concludeExperiment(session, e.id, verdict!, text), "Experimento concluído").then((ok) => ok && onClose())}
          >
            Concluir
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {cautions.length > 0 && (
          <ul className="space-y-1.5">
            {cautions.map((n, i) => (
              <li key={i} className="border-l-2 border-line-strong pl-3 text-xs leading-relaxed text-ink-muted">
                {n.text}
              </li>
            ))}
          </ul>
        )}
        <div role="radiogroup" aria-label="Conclusão" className="space-y-1">
          {VERDICTS.map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={verdict === v}
              onClick={() => setVerdict(v)}
              data-autofocus={v === "supported" ? true : undefined}
              className={cn("flex w-full items-center gap-2 rounded-ctl px-2 py-1.5 text-left text-sm hover:bg-hover", verdict === v && "bg-active")}
            >
              <span className={cn("size-3.5 rounded-full border", verdict === v ? "border-tally bg-tally" : "border-line-strong")} />
              {VERDICT_LABEL[v]}
              {v === "supported" && !reading.attributable && <span className="text-xs text-danger">mais de uma coisa mudou</span>}
            </button>
          ))}
        </div>
        <div>
          <Label htmlFor="exp-conclusion">O que você aprendeu</Label>
          <AutoTextarea id="exp-conclusion" value={text} onChange={(ev) => setText(ev.target.value)} placeholder="O que fazer diferente nos próximos conteúdos, e o que testar em seguida." />
        </div>
      </div>
    </Dialog>
  );
}
