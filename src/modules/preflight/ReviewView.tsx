import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, ChevronDown, ChevronRight, CircleSlash, ExternalLink, History, RotateCcw, Trash2, Undo2 } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { AutoTextarea } from "@/components/ui/Field";
import { PlatformMark } from "@/components/ui/Glyph";
import { MenuItem, Popover } from "@/components/ui/Popover";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/time";
import { formatLabel, getContent, moveContent, PLATFORM_LABEL } from "@/services/repos/content";
import {
  applySuggestion,
  approveReview,
  deleteReview,
  getReview,
  restoreReview,
  revokeApproval,
  runReview,
  setFindingState,
  FINDING_STATE_LABEL,
  REVIEW_STATE_LABEL,
  type Finding,
  type ReviewDetail,
} from "@/services/repos/preflight";
import { HOOK_ALTERNATIVES, HOOK_SECONDS } from "@/services/preflight/hook";
import { ANALYSES, ANALYSIS_LABEL, FIELD_LABEL, KIND_HINT, KIND_LABEL, METHODOLOGY, type AnalysisId, type FindingKind } from "@/services/preflight/types";
import { ReviewStateGlyph } from "./Preflight";
import { CoversPanel } from "./CoversPanel";
import { PersonaPanel } from "./PersonaPanel";
import { AiOpenings, AiPackaging } from "./AiPanels";

const live = { staleTime: 0 } as const;

function useAct() {
  const invalidate = useInvalidate();
  return async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      await invalidate("preflight", "content", "ideas");
      if (ok) toast.ok(ok);
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    }
  };
}

const KIND_TONE: Record<FindingKind, string> = {
  objective: "bg-danger",
  opportunity: "bg-tally",
  subjective: "bg-ink-faint",
};

function Block({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-[11.5px] text-ink-faint">{label}</div>
      <div className="mt-0.5 text-sm leading-relaxed whitespace-pre-wrap text-ink-muted">{children}</div>
    </div>
  );
}

function FindingItem({ f, review, readOnly }: { f: Finding; review: ReviewDetail; readOnly: boolean }) {
  const { session } = useApp();
  const act = useAct();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(f.suggestion ?? "");
  useEffect(() => setDraft(f.suggestion ?? ""), [f.suggestion]);
  const done = f.state !== "open";
  const canApply = !readOnly && f.suggestion != null && (f.field === "title" || f.field === "description" || f.field === "script") && review.subjectExists;

  return (
    <li className={cn("border-b border-line last:border-0", done && "opacity-70")}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-start gap-2.5 py-2.5 text-left"
      >
        <span className={cn("mt-[7px] size-1.5 shrink-0 rounded-full", KIND_TONE[f.kind])} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className={cn("block text-sm", done && "line-through decoration-ink-faint")}>{f.title}</span>
          <span className="mt-0.5 block text-xs text-ink-faint">
            {KIND_LABEL[f.kind]}
            {f.field ? ` · ${FIELD_LABEL[f.field]}` : ""} · {ANALYSIS_LABEL[f.analysis]}
            {f.source === "ai" && " · gerado por IA"}
            {done && ` · ${FINDING_STATE_LABEL[f.state]}`}
          </span>
        </span>
        {open ? <ChevronDown size={14} className="mt-1 text-ink-faint" /> : <ChevronRight size={14} className="mt-1 text-ink-faint" />}
      </button>
      {open && (
        <div className="mb-3 ml-4 space-y-3 border-l border-line pl-4">
          {f.evidence && <Block label="Evidência">{f.evidence}</Block>}
          {f.why && <Block label="Por que importa">{f.why}</Block>}
          {f.action && <Block label="O que fazer">{f.action}</Block>}
          {f.reference && <Block label="Fonte">{f.reference}</Block>}
          {f.note && <Block label="Observação">{f.note}</Block>}
          {canApply && f.state !== "applied" && (
            <div className="rounded-ctl border border-line-strong p-2.5">
              <div className="mb-1 text-[11.5px] text-ink-faint">Sugestão (edite antes de aplicar, se quiser)</div>
              <AutoTextarea aria-label="Texto sugerido" value={draft} onChange={(e) => setDraft(e.target.value)} minRows={1} />
              <div className="mt-2 flex justify-end">
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!draft.trim()}
                  onClick={() => void act(() => applySuggestion(session, f.id, draft), `Aplicado em ${FIELD_LABEL[f.field as "title"].toLowerCase()}`)}
                >
                  Aplicar em {FIELD_LABEL[f.field as "title"].toLowerCase()}
                </Button>
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1">
            {!readOnly && f.state === "open" && (
              <>
                <Button size="sm" icon={<Check size={13} />} onClick={() => void act(() => setFindingState(session, f.id, "resolved"))}>
                  Marcar como resolvido
                </Button>
                <Button size="sm" variant="ghost" icon={<CircleSlash size={13} />} onClick={() => void act(() => setFindingState(session, f.id, "dismissed"))}>
                  Dispensar
                </Button>
              </>
            )}
            {!readOnly && f.state !== "open" && (
              <Button size="sm" variant="ghost" icon={<Undo2 size={13} />} onClick={() => void act(() => setFindingState(session, f.id, "open"))}>
                Reabrir
              </Button>
            )}
            {review.subjectExists && f.field && f.field !== "cover" && (
              <Button
                size="sm"
                variant="ghost"
                icon={<ExternalLink size={13} />}
                onClick={() =>
                  navigate(review.subjectType === "content" ? { module: "production", item: review.subjectId } : { module: "ideavault", item: review.subjectId })
                }
              >
                Abrir {review.subjectType === "content" ? "o conteúdo" : "a ideia"}
              </Button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

function FindingGroups({ review, readOnly }: { review: ReviewDetail; readOnly: boolean }) {
  const [showClosed, setShowClosed] = useState(false);
  const openList = review.findings.filter((f) => f.state === "open");
  const closed = review.findings.filter((f) => f.state !== "open");
  if (review.findings.length === 0) {
    return (
      <p className="py-3 text-sm text-ink-muted">
        Nenhum achado nas análises que rodaram. Confira abaixo o que foi verificado e o que ficou de fora.
      </p>
    );
  }
  return (
    <div className="space-y-5">
      {(["objective", "opportunity", "subjective"] as FindingKind[]).map((k) => {
        const list = openList.filter((f) => f.kind === k);
        if (list.length === 0) return null;
        return (
          <section key={k} aria-label={KIND_LABEL[k]}>
            <div className="flex items-baseline gap-2">
              <h3 className="text-sm font-semibold">
                {k === "objective" ? "Problemas objetivos" : k === "opportunity" ? "Oportunidades de melhoria" : "Sugestões subjetivas"}
              </h3>
              <span className="text-xs text-ink-faint tabular">{list.length}</span>
            </div>
            <p className="text-xs text-ink-faint">{KIND_HINT[k]}</p>
            <ul className="mt-1">
              {list.map((f) => (
                <FindingItem key={f.id} f={f} review={review} readOnly={readOnly} />
              ))}
            </ul>
          </section>
        );
      })}
      {openList.length === 0 && <p className="text-sm text-ink-muted">Tudo o que foi encontrado já foi resolvido, aplicado ou dispensado.</p>}
      {closed.length > 0 && (
        <section>
          <button type="button" onClick={() => setShowClosed((v) => !v)} className="flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
            {showClosed ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            Resolvidos, aplicados e dispensados <span className="text-xs text-ink-faint tabular">{closed.length}</span>
          </button>
          {showClosed && (
            <ul className="mt-1">
              {closed.map((f) => (
                <FindingItem key={f.id} f={f} review={review} readOnly={readOnly} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function HookPanel({ review, opening, readOnly }: { review: ReviewDetail; opening: string; readOnly: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <section aria-labelledby="pf-hook" className="border-t border-line pt-5">
      <h3 id="pf-hook" className="text-sm font-semibold">
        Abertura analisada
      </h3>
      <p className="text-xs text-ink-faint">Mais ou menos os primeiros {HOOK_SECONDS} segundos de fala do roteiro.</p>
      <blockquote className="mt-2 border-l-2 border-tally/60 pl-3 text-sm leading-relaxed text-ink-muted">{opening}</blockquote>
      <button type="button" onClick={() => setShow((v) => !v)} className="mt-3 flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
        {show ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        Outras formas de abrir
      </button>
      {show && (
        <ul className="mt-2 space-y-3">
          {HOOK_ALTERNATIVES.map((a) => (
            <li key={a.name} className="text-sm">
              <div className="font-medium">{a.name}</div>
              <div className="text-ink-muted">{a.how}</div>
              <div className="mt-0.5 text-ink-faint">Modelo: {a.frame}</div>
              <div className="mt-0.5 text-xs text-ink-faint">Diferença: {a.difference}</div>
            </li>
          ))}
          <li className="text-xs text-ink-faint">Modelos para adaptar à mão.</li>
        </ul>
      )}
      {!readOnly && review.subjectExists && <AiOpenings review={review} opening={opening} />}
    </section>
  );
}

function Transparency({ review }: { review: ReviewDetail }) {
  const [open, setOpen] = useState(false);
  const run = review.run!;
  const evaluated = run.criteria.filter((c) => c.status !== "not_evaluated");
  const passed = run.criteria.filter((c) => c.status === "pass").length;
  return (
    <section aria-labelledby="pf-criteria" className="border-t border-line pt-5">
      <button type="button" id="pf-criteria" onClick={() => setOpen((v) => !v)} className="flex items-center gap-1.5 text-sm font-semibold">
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        Critérios e limites desta avaliação
      </button>
      <p className="mt-0.5 text-xs text-ink-faint">
        {passed} de {evaluated.length} critérios avaliados sem achados · {run.criteria.length - evaluated.length} não puderam ser avaliados · metodologia {run.methodology}
        {run.methodology !== METHODOLOGY && " (anterior à atual)"}
      </p>
      {open && (
        <div className="mt-3 grid gap-6 md:grid-cols-2">
          <div>
            {ANALYSES.filter((a) => run.criteria.some((c) => c.analysis === a)).map((a) => (
              <div key={a} className="mb-3">
                <div className="text-xs text-ink-faint">{ANALYSIS_LABEL[a]}</div>
                <ul className="mt-1 space-y-0.5">
                  {run.criteria
                    .filter((c) => c.analysis === a)
                    .map((c) => (
                      <li key={c.rule} className="flex gap-2 text-[13px]">
                        <span
                          className={cn(
                            "mt-[7px] size-1.5 shrink-0 rounded-full",
                            c.status === "pass" ? "bg-ink-muted" : c.status === "finding" ? "bg-tally" : "border border-ink-faint",
                          )}
                          aria-label={c.status === "pass" ? "Sem achados" : c.status === "finding" ? "Com achado" : "Não avaliado"}
                        />
                        <span className={cn(c.status === "not_evaluated" ? "text-ink-faint" : "text-ink-muted")}>
                          {c.label}
                          {c.reason && <span className="text-ink-faint"> — {c.reason}</span>}
                        </span>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
          <div>
            <div className="text-xs text-ink-faint">Limites</div>
            <ul className="mt-1 space-y-1">
              {run.limitations.map((l) => (
                <li key={l} className="text-[13px] text-ink-muted">
                  {l}
                </li>
              ))}
              <li className="text-[13px] text-ink-muted">
                As análises são critérios internos do IMUNIXX, não notas oficiais das plataformas, e não garantem alcance nem visualizações.
              </li>
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}

function ApproveDialog({ review, open, onClose }: { review: ReviewDetail; open: boolean; onClose: () => void }) {
  const { session } = useApp();
  const act = useAct();
  const [note, setNote] = useState("");
  const openIssues = review.open.objective;
  useEffect(() => {
    if (open) setNote("");
  }, [open]);

  async function approve() {
    const ok = await act(() => approveReview(session, review.id, { note: note.trim() || undefined, acceptOpenIssues: openIssues > 0 }));
    if (!ok) return;
    onClose();
    if (review.subjectType === "content") {
      const item = await getContent(session, review.subjectId);
      if (item && item.stage !== "ready" && item.stage !== "published") {
        toast.ok("Revisão aprovada", {
          label: "Mover para Pronto para publicar",
          run: () => void act(() => moveContent(session, item.id, { stage: "ready" }), "Movido para Pronto para publicar"),
        });
        return;
      }
    }
    toast.ok("Revisão aprovada");
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Aprovar revisão"
      description="A aprovação libera o conteúdo para o Publisher. Nada é publicado agora."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => void approve()}>
            {openIssues > 0 ? "Aprovar mesmo assim" : "Aprovar"}
          </Button>
        </>
      }
    >
      {openIssues > 0 && (
        <p className="mb-3 text-sm text-ink-muted">
          {openIssues === 1 ? "Há 1 problema objetivo aberto" : `Há ${openIssues} problemas objetivos abertos`}. Eles ficam registrados na aprovação.
        </p>
      )}
      <label className="mb-1.5 block text-xs text-ink-muted" htmlFor="pf-note">
        Observação (opcional)
      </label>
      <textarea
        id="pf-note"
        data-autofocus
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={3}
        className="w-full rounded-ctl border border-line-strong bg-canvas p-2 text-sm outline-none focus:border-tally/70"
      />
    </Dialog>
  );
}

function AnalysesStrip({ review }: { review: ReviewDetail }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {review.run!.analyses.map((a) => (
        <li key={a.id} className={cn("flex items-center gap-1.5 max-md:w-full max-md:flex-wrap", a.ran ? "text-ink-muted" : "text-ink-faint")} title={a.reason}>
          {a.ran ? <Check size={12} /> : <span className="size-2.5 rounded-full border border-ink-faint" aria-hidden />}
          {ANALYSIS_LABEL[a.id]}
          {!a.ran && a.reason && <span>— {a.reason}</span>}
        </li>
      ))}
    </ul>
  );
}

export function ReviewView({ id }: { id: string }) {
  const { session } = useApp();
  const act = useAct();
  const [runId, setRunId] = useState<string | undefined>();
  const [approving, setApproving] = useState(false);
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: [...qk.preflight, "review", id, runId ?? "latest"], queryFn: () => getReview(session, id, runId), ...live });
  useEffect(() => setRunId(undefined), [id]);

  if (q.isLoading) return null;
  const review = q.data;
  if (!review) {
    return (
      <div className="p-8 text-sm text-ink-muted">
        Esta revisão não existe mais.{" "}
        <button type="button" className="text-tally hover:underline" onClick={() => navigate({ module: "preflight" })}>
          Voltar ao Preflight
        </button>
      </div>
    );
  }
  const latest = review.runs[0];
  const readOnly = !!review.run && review.run.id !== latest?.id;
  const ranAnalyses: AnalysisId[] = review.run?.analyses.filter((a) => a.ran || a.reason !== "Não escolhida nesta avaliação.").map((a) => a.id) ?? [
    "quality",
    "hook",
    "cover",
  ];

  async function reevaluate() {
    setBusy(true);
    const wasApproved = review!.approvedAt != null;
    const ok = await act(() => runReview(session, review!.id, ranAnalyses.filter((a) => a !== "persona")));
    setBusy(false);
    if (ok) {
      setRunId(undefined);
      toast.ok(wasApproved ? "Avaliado de novo. A aprovação anterior foi retirada." : "Avaliado de novo");
    }
  }

  async function remove() {
    if (!(await act(() => deleteReview(session, review!.id)))) return;
    navigate({ module: "preflight" });
    toast.ok("Revisão excluída", {
      label: "Desfazer",
      run: () => void act(() => restoreReview(session, review!.id)).then(() => navigate({ module: "preflight", item: review!.id })),
    });
  }

  return (
    <>
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line px-4 max-md:h-auto max-md:flex-wrap max-md:gap-y-1.5 max-md:py-2">
        <IconButton label="Voltar ao Preflight" onClick={() => navigate({ module: "preflight" })}>
          <ArrowLeft size={15} />
        </IconButton>
        <ReviewStateGlyph state={review.state} />
        <h1 className="condensed min-w-0 truncate text-[17px] font-semibold tracking-[-0.01em] max-md:basis-[calc(100%-76px)] max-md:grow">{review.title}</h1>
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-ink-muted">
          <PlatformMark platform={review.platform} />
          {PLATFORM_LABEL[review.platform]}
          {review.format && ` · ${formatLabel(review.platform, review.format)}`}
        </span>
        <span className="shrink-0 text-xs text-ink-faint">{REVIEW_STATE_LABEL[review.state]}</span>
        <div className="ml-auto flex items-center gap-2">
          {review.runs.length > 1 && (
            <Popover
              align="end"
              width={240}
              trigger={({ toggle }) => (
                <Button size="sm" variant="ghost" icon={<History size={13} />} onClick={toggle}>
                  Avaliação {review.run?.number}
                </Button>
              )}
            >
              {(close) =>
                review.runs.map((r, i) => (
                  <MenuItem
                    key={r.id}
                    active={r.id === review.run?.id}
                    onSelect={() => {
                      setRunId(i === 0 ? undefined : r.id);
                      close();
                    }}
                    hint={<span className="text-xs text-ink-faint tabular">{fmt.dateShort(r.createdAt)}</span>}
                  >
                    Avaliação {r.number}
                    {i === 0 ? " (atual)" : ""}
                  </MenuItem>
                ))
              }
            </Popover>
          )}
          {review.subjectExists && !readOnly && (
            <Button size="sm" icon={<RotateCcw size={13} />} disabled={busy} onClick={() => void reevaluate()}>
              {review.runCount === 0 ? "Avaliar" : "Reavaliar"}
            </Button>
          )}
          {!readOnly &&
            review.runCount > 0 &&
            (review.approvedAt ? (
              <Button size="sm" variant="ghost" onClick={() => void act(() => revokeApproval(session, review.id), "Aprovação retirada")}>
                Retirar aprovação
              </Button>
            ) : (
              <Button size="sm" variant="primary" onClick={() => setApproving(true)}>
                Aprovar
              </Button>
            ))}
          <IconButton label="Excluir revisão" onClick={() => void remove()} className="hover:text-danger">
            <Trash2 size={14} />
          </IconButton>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="max-w-[820px] space-y-6 px-6 py-5">
          {readOnly && (
            <div className="flex items-center gap-3 rounded-ctl border border-line-strong px-3 py-2 text-sm text-ink-muted">
              Você está vendo a avaliação {review.run?.number}, de {fmt.dateTime(review.run!.createdAt)}. Ela mostra o conteúdo como era naquele momento.
              <button type="button" className="ml-auto text-tally hover:underline" onClick={() => setRunId(undefined)}>
                Ver a atual
              </button>
            </div>
          )}
          {!review.subjectExists && (
            <p className="text-sm text-ink-muted">
              {review.subjectType === "content" ? "O conteúdo" : "A ideia"} desta revisão foi excluído. O relatório continua aqui para consulta.
            </p>
          )}
          {review.approvedAt && !readOnly && (
            <p className="text-sm text-ink-muted">
              Aprovada por você em {fmt.dateTime(review.approvedAt)}.{review.approvalNote && ` ${review.approvalNote}`} O Publisher só recebe conteúdos aprovados.
            </p>
          )}

          {review.run ? (
            <>
              <div className="space-y-2">
                <p className="text-xs text-ink-faint">
                  Avaliação {review.run.number} · {fmt.dateTime(review.run.createdAt)} · leu: título
                  {review.run.inputs.description ? ", descrição" : ""}
                  {review.run.inputs.script ? ", roteiro" : ""}
                  {review.run.inputs.durationSeconds ? ", duração" : ""}
                  {review.run.inputs.covers?.length ? `, ${fmt.count(review.run.inputs.covers.length, "capa", "capas")}` : ""} e o seu perfil
                </p>
                <AnalysesStrip review={review} />
              </div>
              <FindingGroups review={review} readOnly={readOnly} />
              {review.run.opening && <HookPanel review={review} opening={review.run.opening} readOnly={readOnly} />}
              {!readOnly && review.subjectExists && <AiPackaging review={review} />}
            </>
          ) : (
            <p className="text-sm text-ink-muted">Esta revisão ainda não foi avaliada.</p>
          )}

          {!readOnly && <CoversPanel review={review} />}
          {!readOnly && review.run && <PersonaPanel review={review} />}
          {review.run && <Transparency review={review} />}
        </div>
      </div>
      <ApproveDialog review={review} open={approving} onClose={() => setApproving(false)} />
    </>
  );
}
