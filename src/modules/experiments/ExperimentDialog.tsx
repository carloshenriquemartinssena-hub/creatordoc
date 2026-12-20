import { useDeferredValue, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useSession } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { AutoTextarea, Input, Label } from "@/components/ui/Field";
import { PlatformMark, StageGlyph } from "@/components/ui/Glyph";
import { MenuItem, Popover } from "@/components/ui/Popover";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { listBoard, PLATFORM_LABEL, PLATFORMS, type Platform } from "@/services/repos/content";
import {
  createExperiment,
  MAX_METRICS,
  SUGGESTED_METRICS,
  updateExperiment,
  VARIABLE_LABEL,
  VARIABLES,
  type Experiment,
  type Variable,
} from "@/services/repos/experiments";

const chip = (on: boolean) =>
  cn("h-[26px] rounded-[4px] border px-2 text-xs transition-colors disabled:opacity-50", on ? "border-tally/60 text-ink" : "border-line text-ink-muted hover:text-ink");

interface Picked {
  id: string;
  title: string;
}

/** Picks a card for one side of the test. */
export function ContentPick({ label, value, onChange, exclude }: { label: string; value: Picked | null; onChange: (v: Picked | null) => void; exclude?: string | null }) {
  const session = useSession();
  const [term, setTerm] = useState("");
  const search = useDeferredValue(term);
  const list = useQuery({ queryKey: [...qk.content, "board", "pick", search], queryFn: () => listBoard(session, { search }) });
  return (
    <div className="flex items-center gap-1">
      <Popover
        width={320}
        trigger={({ toggle }) => (
          <button
            type="button"
            aria-label={label}
            onClick={toggle}
            className={cn("h-[30px] min-w-0 flex-1 truncate rounded-ctl border border-line-strong bg-canvas px-2.5 text-left text-sm", !value && "text-ink-faint")}
          >
            {value?.title ?? "Escolher conteúdo (opcional)"}
          </button>
        )}
      >
        {(close) => (
          <div>
            <input
              data-autofocus
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Buscar conteúdo"
              className="mb-1 h-[30px] w-full rounded-[6px] bg-canvas px-2 text-sm outline-none placeholder:text-ink-faint"
            />
            {(list.data ?? [])
              .filter((c) => c.id !== exclude)
              .slice(0, 12)
              .map((c) => (
                <MenuItem
                  key={c.id}
                  active={c.id === value?.id}
                  icon={<StageGlyph stage={c.stage} />}
                  onSelect={() => {
                    close();
                    onChange({ id: c.id, title: c.title });
                  }}
                >
                  {c.title}
                </MenuItem>
              ))}
            {list.data?.length === 0 && <p className="px-2 py-1.5 text-xs text-ink-faint">Nenhum conteúdo encontrado.</p>}
          </div>
        )}
      </Popover>
      {value && (
        <button type="button" aria-label={`Tirar ${label.toLowerCase()}`} onClick={() => onChange(null)} className="p-1 text-ink-faint hover:text-ink">
          <X size={13} />
        </button>
      )}
    </div>
  );
}

export function ExperimentDialog({ open, onClose, experiment }: { open: boolean; onClose: () => void; experiment?: Experiment }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const frozen = !!experiment && experiment.status !== "planned";
  const [title, setTitle] = useState("");
  const [hypothesis, setHypothesis] = useState("");
  const [variable, setVariable] = useState<Variable>("hook");
  const [variableNote, setVariableNote] = useState("");
  const [otherChanges, setOtherChanges] = useState<Variable[]>([]);
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [control, setControl] = useState<Picked | null>(null);
  const [variant, setVariant] = useState<Picked | null>(null);
  const [controlNote, setControlNote] = useState("");
  const [variantNote, setVariantNote] = useState("");
  const [metrics, setMetrics] = useState<string[]>([]);
  const [metricDraft, setMetricDraft] = useState("");
  const [success, setSuccess] = useState("");
  const [windowDays, setWindowDays] = useState("7");
  const [context, setContext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const e = experiment;
    setTitle(e?.title ?? "");
    setHypothesis(e?.hypothesis ?? "");
    setVariable(e?.variable ?? "hook");
    setVariableNote(e?.variableNote ?? "");
    setOtherChanges(e?.otherChanges ?? []);
    setPlatform(e?.platform ?? null);
    setControl(e?.control ? { id: e.control.id, title: e.control.title } : null);
    setVariant(e?.variant ? { id: e.variant.id, title: e.variant.title } : null);
    setControlNote(e?.controlNote ?? "");
    setVariantNote(e?.variantNote ?? "");
    setMetrics(e?.metrics ?? []);
    setMetricDraft("");
    setSuccess(e?.successCriteria ?? "");
    setWindowDays(String(e?.windowDays ?? 7));
    setContext(e?.context ?? "");
    setError(null);
  }, [open, experiment]);

  const toggleMetric = (m: string) => setMetrics((list) => (list.includes(m) ? list.filter((x) => x !== m) : [...list, m]));

  async function submit() {
    const days = Number(windowDays);
    setSaving(true);
    try {
      const base = {
        title,
        variableNote,
        platform,
        controlContentId: control?.id ?? null,
        variantContentId: variant?.id ?? null,
        controlNote,
        variantNote,
        windowDays: days,
        context,
      };
      const design = { hypothesis, variable, otherChanges, metrics, successCriteria: success };
      if (experiment) {
        await updateExperiment(session, experiment.id, frozen ? base : { ...base, ...design });
        toast.ok("Experimento atualizado");
      } else {
        const id = await createExperiment(session, { ...base, ...design });
        toast.ok("Experimento criado");
        navigate({ module: "experiments", item: id });
      }
      await invalidate("experiments");
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={experiment ? "Editar experimento" : "Novo experimento"}
      description={experiment ? undefined : "Mude uma coisa só entre dois conteúdos e decida antes o que medir. Assim o resultado diz alguma coisa."}
      width={620}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={saving || !title.trim()} onClick={() => void submit()}>
            {experiment ? "Salvar" : "Criar experimento"}
          </Button>
        </>
      }
    >
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div>
          <Label htmlFor="exp-title">Nome</Label>
          <Input id="exp-title" data-autofocus value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Gancho com o resultado primeiro" />
        </div>

        {frozen && (
          <p className="rounded-ctl border border-line px-3 py-2 text-xs text-ink-muted">
            O teste já começou: hipótese, variável, métricas e critério ficam como foram decididos.
          </p>
        )}
        <fieldset disabled={frozen} className="space-y-5">
          <div>
            <Label htmlFor="exp-hyp">Hipótese</Label>
            <AutoTextarea
              id="exp-hyp"
              minRows={1}
              value={hypothesis}
              onChange={(e) => setHypothesis(e.target.value)}
              placeholder="Se eu mostrar o pão pronto nos 3 primeiros segundos, mais gente assiste até o fim."
            />
          </div>
          <div>
            <h3 className="mb-1.5 text-xs text-ink-muted">O que muda entre os dois</h3>
            <div role="radiogroup" aria-label="Variável" className="flex flex-wrap gap-1">
              {VARIABLES.map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={variable === v}
                  onClick={() => {
                    setVariable(v);
                    setOtherChanges((list) => list.filter((x) => x !== v));
                  }}
                  className={chip(variable === v)}
                >
                  {VARIABLE_LABEL[v]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <h3 className="mb-1 text-xs text-ink-muted">Mais alguma coisa ficou diferente?</h3>
            <p className="mb-1.5 text-xs text-ink-faint">Seja honesto aqui: com duas mudanças, o resultado não aponta para nenhuma delas.</p>
            <div className="flex flex-wrap gap-1">
              {VARIABLES.filter((v) => v !== variable).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="checkbox"
                  aria-checked={otherChanges.includes(v)}
                  onClick={() => setOtherChanges((list) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]))}
                  className={chip(otherChanges.includes(v))}
                >
                  {VARIABLE_LABEL[v]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <h3 className="mb-1 text-xs text-ink-muted">Métricas, decididas antes</h3>
            <div className="flex flex-wrap gap-1">
              {[...SUGGESTED_METRICS, ...metrics.filter((m) => !SUGGESTED_METRICS.includes(m))].map((m) => (
                <button key={m} type="button" role="checkbox" aria-checked={metrics.includes(m)} onClick={() => toggleMetric(m)} className={chip(metrics.includes(m))}>
                  {m}
                </button>
              ))}
              <input
                value={metricDraft}
                onChange={(e) => setMetricDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (metricDraft.trim()) setMetrics((list) => [...list, metricDraft.trim()]);
                    setMetricDraft("");
                  }
                }}
                aria-label="Outra métrica"
                placeholder="Outra… (Enter)"
                className="h-[26px] w-32 rounded-[4px] border border-dashed border-line bg-transparent px-2 text-xs outline-none placeholder:text-ink-faint"
              />
            </div>
            <p className="mt-1 text-xs text-ink-faint">Até {MAX_METRICS}. Você digita os números das plataformas; nada é inventado.</p>
          </div>
          <div>
            <Label htmlFor="exp-success">Critério de sucesso</Label>
            <AutoTextarea id="exp-success" minRows={1} value={success} onChange={(e) => setSuccess(e.target.value)} placeholder="Ex.: retenção média 10 pontos acima do controle" />
          </div>
        </fieldset>

        <div>
          <Label htmlFor="exp-varnote">Como é a mudança, exatamente</Label>
          <AutoTextarea id="exp-varnote" minRows={1} value={variableNote} onChange={(e) => setVariableNote(e.target.value)} placeholder="Controle abre com a pergunta; variante abre com o pão cortado." />
        </div>

        <section className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
          <div className="space-y-1.5">
            <h3 className="text-xs text-ink-muted">Controle</h3>
            <ContentPick label="Conteúdo de controle" value={control} onChange={setControl} exclude={variant?.id} />
            <AutoTextarea minRows={1} aria-label="Nota do controle" value={controlNote} onChange={(e) => setControlNote(e.target.value)} placeholder="Como é o controle" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-xs text-ink-muted">Variante</h3>
            <ContentPick label="Conteúdo da variante" value={variant} onChange={setVariant} exclude={control?.id} />
            <AutoTextarea minRows={1} aria-label="Nota da variante" value={variantNote} onChange={(e) => setVariantNote(e.target.value)} placeholder="Como é a variante" />
          </div>
        </section>

        <section className="grid grid-cols-[minmax(0,1fr)_140px] gap-4 max-md:grid-cols-1">
          <div>
            <h3 className="mb-1.5 text-xs text-ink-muted">Plataforma</h3>
            <div role="radiogroup" aria-label="Plataforma" className="flex rounded-ctl border border-line p-0.5">
              {[null, ...PLATFORMS].map((p) => (
                <button
                  key={p ?? "none"}
                  type="button"
                  role="radio"
                  aria-checked={platform === p}
                  onClick={() => setPlatform(p)}
                  className={cn(
                    "flex h-[26px] flex-1 items-center justify-center gap-1.5 rounded-[4px] text-xs transition-colors",
                    platform === p ? "bg-active text-ink" : "text-ink-muted hover:text-ink",
                  )}
                >
                  {p && <PlatformMark platform={p} muted={platform !== p} />}
                  {p ? PLATFORM_LABEL[p] : "Várias"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <Label htmlFor="exp-window">Janela</Label>
            <div className="flex items-center gap-2">
              <Input
                id="exp-window"
                inputMode="numeric"
                value={windowDays}
                onChange={(e) => setWindowDays(e.target.value.replace(/\D/g, "").slice(0, 3))}
                className="w-16 text-right tabular"
              />
              <span className="text-xs text-ink-muted">dias</span>
            </div>
          </div>
        </section>

        <div>
          <Label htmlFor="exp-context">Contexto</Label>
          <AutoTextarea id="exp-context" minRows={1} value={context} onChange={(e) => setContext(e.target.value)} placeholder="Algo fora do comum no período: feriado, colaboração, tendência, queda da plataforma…" />
        </div>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
