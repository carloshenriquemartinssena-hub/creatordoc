import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Plus, ThumbsUp, Timer, Trash2, X } from "lucide-react";
import { openDialog } from "@/app/actions";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { PlatformMark, StageGlyph } from "@/components/ui/Glyph";
import { MenuItem, Popover } from "@/components/ui/Popover";
import { errorMessage, toast } from "@/components/ui/Toast";
import { PageHeader } from "@/layouts/PageHeader";
import { cn } from "@/lib/cn";
import { addDaysTo, periodContaining, periodLabel, previousPeriod, type Period, type PeriodKind } from "@/lib/period";
import { zonedDate } from "@/lib/zoned";
import { PLATFORMS, type Platform } from "@/services/repos/content";
import {
  backlog,
  createGoal,
  GOAL_METRICS,
  goalProgress,
  listInsights,
  listWorkSessions,
  measure,
  recordFeedback,
  removeGoal,
  removeWorkSession,
  restoreGoal,
  restoreWorkSession,
  SESSION_KIND_LABEL,
  SESSION_KINDS,
  stageTimes,
  undoFeedback,
  updateGoalTarget,
  type GoalMetric,
  type GoalProgress,
  type PeriodMetrics,
  type ShownInsight,
} from "@/services/repos/productivity";
import { useProfile } from "@/modules/settings/ProfileSection";
import { propButton } from "@/modules/content/pickers";
import { durationLabel } from "./LogSessionDialog";

const PLATFORM_LABEL: Record<Platform, string> = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram" };
const metricDef = (id: GoalMetric) => GOAL_METRICS.find((m) => m.id === id)!;
/** Fresh on every visit: other modules change what these numbers count. */
const live = { staleTime: 0 } as const;

const hours = (minutes: number) => (minutes / 60).toLocaleString("pt-BR", { maximumFractionDigits: 1 });

function Delta({ now, before }: { now: number; before: number }) {
  const diff = now - before;
  if (now === 0 && before === 0) return <span className="text-ink-faint">—</span>;
  return (
    <span className="text-ink-faint tabular">
      {diff === 0 ? "igual ao anterior" : `${diff > 0 ? "+" : "−"}${Math.abs(diff).toLocaleString("pt-BR")} vs. anterior`}
    </span>
  );
}

function Figure({ value, label, delta }: { value: string; label: string; delta: React.ReactNode }) {
  return (
    <div className="min-w-0 px-5 first:pl-0 max-md:px-0">
      <div className="condensed text-[26px] leading-none font-semibold tabular tracking-[-0.02em]">{value}</div>
      <div className="mt-1.5 text-xs text-ink-muted">{label}</div>
      <div className="mt-0.5 text-[11px]">{delta}</div>
    </div>
  );
}

function SectionTitle({ id, children, aside }: { id: string; children: string; aside?: React.ReactNode }) {
  return (
    <div className="mb-2 flex h-7 items-center gap-2">
      <h2 id={id} className="text-sm font-semibold">
        {children}
      </h2>
      {aside}
    </div>
  );
}

// ─── Goals ──────────────────────────────────────────────────────────────────

function goalTitle(p: GoalProgress) {
  const m = metricDef(p.goal.metric);
  const target = p.goal.metric === "work_minutes" ? p.goal.target / 60 : p.goal.target;
  const noun = target === 1 ? m.noun[0] : m.noun[1];
  return `${target.toLocaleString("pt-BR")} ${noun} por ${p.goal.period === "week" ? "semana" : "mês"}`;
}

function shown(metric: GoalMetric, v: number) {
  return metric === "work_minutes" ? `${hours(v)} h` : v.toLocaleString("pt-BR");
}

function GoalRow({ p, onChanged }: { p: GoalProgress; onChanged: () => Promise<unknown> }) {
  const { session } = useApp();
  const [editing, setEditing] = useState(false);
  const isHours = p.goal.metric === "work_minutes";
  const target = isHours ? p.goal.target / 60 : p.goal.target;
  const [draft, setDraft] = useState(String(target));
  const ratio = Math.min(1, p.current.value / p.goal.target);

  async function saveTarget() {
    setEditing(false);
    const n = Number(draft.replace(",", "."));
    const value = isHours ? Math.round(n * 60) : n;
    if (value === p.goal.target) return;
    try {
      await updateGoalTarget(session, p.goal.id, value);
      await onChanged();
    } catch (e) {
      setDraft(String(target));
      toast.error(errorMessage(e));
    }
  }

  async function remove() {
    await removeGoal(session, p.goal.id);
    await onChanged();
    toast.ok("Meta removida", {
      label: "Desfazer",
      run: async () => {
        try {
          await restoreGoal(session, p.goal.id);
        } catch (e) {
          toast.error(errorMessage(e));
        }
        await onChanged();
      },
    });
  }

  const history = [...p.history].reverse();
  return (
    <li className="group grid grid-cols-[minmax(0,1fr)_120px_auto_28px] items-center gap-4 py-2.5">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-sm">
          {p.goal.platform && <PlatformMark platform={p.goal.platform} />}
          {editing ? (
            <input
              autoFocus
              aria-label="Nova meta"
              inputMode="numeric"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={saveTarget}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                if (e.key === "Escape") {
                  setDraft(String(target));
                  setEditing(false);
                }
              }}
              className="h-6 w-16 rounded-[4px] border border-line-strong bg-canvas px-1.5 text-sm tabular outline-none"
            />
          ) : (
            <button
              type="button"
              title="Ajustar meta"
              onClick={() => {
                setDraft(String(target));
                setEditing(true);
              }}
              className="truncate text-left hover:underline"
            >
              {goalTitle(p)}
            </button>
          )}
          {p.goal.platform && <span className="text-xs text-ink-faint">no {PLATFORM_LABEL[p.goal.platform]}</span>}
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--color-exp-0)]" aria-hidden>
            <div className="h-full rounded-full bg-tally transition-[width]" style={{ width: `${ratio * 100}%` }} />
          </div>
          <span className="shrink-0 text-xs tabular text-ink-muted">
            {shown(p.goal.metric, p.current.value)} de {shown(p.goal.metric, p.goal.target)}
          </span>
        </div>
      </div>
      <div className="text-xs text-ink-faint">
        {p.current.achieved ? (
          <span className="inline-flex items-center gap-1 text-ink">
            <Check size={12} className="text-tally" /> Meta cumprida
          </span>
        ) : (
          `Faltam ${shown(p.goal.metric, p.goal.target - p.current.value)}`
        )}
      </div>
      <div className="flex items-center gap-[3px]" aria-label={`Períodos anteriores: ${p.history.filter((h) => h.achieved).length} de ${p.history.length} cumpridos`}>
        {history.map((h) => (
          <span
            key={h.period.start}
            title={`${periodLabel(h.period)}: ${shown(p.goal.metric, h.value)}${h.achieved ? " · cumprida" : ""}`}
            className={cn("size-[9px] rounded-[2px]", h.achieved ? "bg-tally" : "bg-[var(--color-exp-0)] ring-1 ring-line ring-inset")}
          />
        ))}
      </div>
      <IconButton label="Remover meta" onClick={() => void remove()} className="opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 focus-visible:opacity-100">
        <Trash2 size={13} />
      </IconButton>
    </li>
  );
}

function NewGoal({ onDone, onCancel }: { onDone: () => Promise<unknown>; onCancel: () => void }) {
  const { session } = useApp();
  const [metric, setMetric] = useState<GoalMetric>("content_published");
  const [period, setPeriod] = useState<PeriodKind>("week");
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [target, setTarget] = useState("3");
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const n = Number(target.replace(",", "."));
    try {
      await createGoal(session, {
        metric,
        period,
        target: metric === "work_minutes" ? Math.round(n * 60) : n,
        platform: metric === "content_published" ? platform : null,
      });
      await onDone();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <form
      className="mt-2 rounded-panel border border-line px-4 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <div className="w-[64px]">
          <input
            data-autofocus
            autoFocus
            aria-label={metric === "work_minutes" ? "Meta em horas" : "Meta"}
            inputMode="decimal"
            value={target}
            onChange={(e) => {
              setTarget(e.target.value);
              setError(null);
            }}
            className="h-7 w-full rounded-ctl border border-line-strong bg-canvas px-2 text-sm tabular outline-none focus:border-tally"
          />
        </div>
        <Popover
          width={230}
          trigger={({ toggle }) => (
            <button type="button" onClick={toggle} className={propButton}>
              {metricDef(metric).label.toLowerCase()}
              <ChevronDown size={12} className="text-ink-faint" />
            </button>
          )}
        >
          {(close) =>
            GOAL_METRICS.map((m) => (
              <MenuItem
                key={m.id}
                active={m.id === metric}
                onSelect={() => {
                  setMetric(m.id);
                  setError(null);
                  close();
                }}
              >
                {m.label}
              </MenuItem>
            ))
          }
        </Popover>
        {metric === "content_published" && (
          <Popover
            width={180}
            trigger={({ toggle }) => (
              <button type="button" onClick={toggle} className={propButton}>
                {platform ? (
                  <>
                    <PlatformMark platform={platform} /> no {PLATFORM_LABEL[platform]}
                  </>
                ) : (
                  "em todas as plataformas"
                )}
                <ChevronDown size={12} className="text-ink-faint" />
              </button>
            )}
          >
            {(close) => (
              <>
                <MenuItem active={platform === null} onSelect={() => (setPlatform(null), close())}>
                  Todas as plataformas
                </MenuItem>
                {PLATFORMS.map((p) => (
                  <MenuItem key={p} active={platform === p} icon={<PlatformMark platform={p} />} onSelect={() => (setPlatform(p), close())}>
                    {PLATFORM_LABEL[p]}
                  </MenuItem>
                ))}
              </>
            )}
          </Popover>
        )}
        <div role="radiogroup" aria-label="Período da meta" className="flex rounded-ctl border border-line p-0.5">
          {(["week", "month"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={period === k}
              onClick={() => setPeriod(k)}
              className={cn("h-[22px] rounded-[4px] px-2 text-xs", period === k ? "bg-active text-ink" : "text-ink-faint hover:text-ink-muted")}
            >
              {k === "week" ? "por semana" : "por mês"}
            </button>
          ))}
        </div>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Cancelar
          </Button>
          <Button size="sm" type="submit">
            Criar meta
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

function GoalsSection() {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const weekStartsOn = settings["general.weekStartsOn"];
  const [adding, setAdding] = useState(false);
  const goals = useQuery({ queryKey: [...qk.productivity, "goals", weekStartsOn], queryFn: () => goalProgress(session, weekStartsOn), ...live });
  const refresh = () => invalidate("productivity");
  const list = goals.data ?? [];

  return (
    <section aria-labelledby="goals-title">
      <SectionTitle
        id="goals-title"
        aside={
          !adding && (
            <Button size="sm" variant="ghost" icon={<Plus size={13} />} onClick={() => setAdding(true)} className="ml-auto">
              Nova meta
            </Button>
          )
        }
      >
        Metas
      </SectionTitle>
      {list.length > 0 && (
        <ul className="divide-y divide-line border-y border-line">
          {list.map((p) => (
            <GoalRow key={`${p.goal.id}:${p.goal.target}`} p={p} onChanged={refresh} />
          ))}
        </ul>
      )}
      {adding ? (
        <NewGoal
          onCancel={() => setAdding(false)}
          onDone={async () => {
            setAdding(false);
            await refresh();
            toast.ok("Meta criada");
          }}
        />
      ) : (
        list.length === 0 &&
        goals.isSuccess && (
          <p className="rounded-panel border border-line px-4 py-5 text-sm text-ink-faint">
            Defina quanto quer publicar, produzir ou trabalhar por semana ou por mês. O progresso é contado pelo que você faz no IMUNIXX.
          </p>
        )
      )}
      {list.length > 0 && (
        <p className="mt-2 text-xs text-ink-faint">Cada meta mede o período atual. Os quadradinhos mostram os períodos anteriores desde que a meta foi criada.</p>
      )}
    </section>
  );
}

// ─── Insights ───────────────────────────────────────────────────────────────

function InsightsSection() {
  const { session } = useApp();
  const invalidate = useInvalidate();
  const profile = useProfile();
  const planned = profile.data?.postsPerWeek ?? null;
  const insights = useQuery({
    queryKey: [...qk.productivity, "insights", planned],
    queryFn: () => listInsights(session, planned),
    enabled: profile.isSuccess,
    ...live,
  });

  async function feedback(i: ShownInsight, verdict: "useful" | "dismissed") {
    const id = await recordFeedback(session, i, verdict);
    await invalidate("productivity");
    if (verdict === "dismissed") {
      toast.ok("Observação dispensada por 30 dias", {
        label: "Desfazer",
        run: async () => {
          await undoFeedback(session, id);
          await invalidate("productivity");
        },
      });
    }
  }

  const list = insights.data ?? [];
  return (
    <section aria-labelledby="insights-title">
      <SectionTitle id="insights-title">Observações sobre o seu fluxo</SectionTitle>
      {list.length === 0 ? (
        <p className="px-2 text-sm text-ink-faint">
          Nada a apontar agora. As observações aparecem quando seus registros mostram um padrão claro, como uma etapa que demora mais que as outras.
        </p>
      ) : (
        <ul className="space-y-2">
          {list.map((i) => (
            <li key={`${i.kind}/${i.subject}`} className="rounded-panel border border-line px-4 py-3">
              <p className="text-sm text-ink">{i.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">{i.evidence}</p>
              <div className="mt-2.5 flex items-center gap-1">
                {i.action && (
                  <Button size="sm" onClick={() => navigate({ module: i.action!.module })}>
                    {i.action.label}
                  </Button>
                )}
                <span className="ml-auto" />
                {i.markedUseful ? (
                  <span className="inline-flex items-center gap-1 px-2 text-xs text-ink-faint">
                    <ThumbsUp size={12} /> Marcada como útil
                  </span>
                ) : (
                  <Button size="sm" variant="ghost" icon={<ThumbsUp size={12} />} onClick={() => void feedback(i, "useful")}>
                    Útil
                  </Button>
                )}
                <Button size="sm" variant="ghost" icon={<X size={12} />} onClick={() => void feedback(i, "dismissed")}>
                  Dispensar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ─── Stage times ────────────────────────────────────────────────────────────

function StageTimesSection() {
  const { session } = useApp();
  const times = useQuery({ queryKey: [...qk.productivity, "stages"], queryFn: () => stageTimes(session), ...live });
  const rows = times.data ?? [];
  const max = Math.max(1, ...rows.map((r) => r.medianDays ?? 0));
  const anyData = rows.some((r) => r.samples > 0 || r.current > 0);
  return (
    <section aria-labelledby="stages-title">
      <SectionTitle id="stages-title" aside={<span className="text-xs text-ink-faint">últimos 90 dias</span>}>
        Tempo em cada etapa
      </SectionTitle>
      {!anyData && times.isSuccess ? (
        <p className="px-2 text-sm text-ink-faint">Mova conteúdos pelo Production Board e o tempo de cada etapa aparece aqui.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-ink-faint">
              <th className="h-7 font-normal">Etapa</th>
              <th className="h-7 font-normal">Tempo típico</th>
              <th className="h-7 w-[90px] text-right font-normal">Agora</th>
              <th className="h-7 w-[130px] text-right font-normal">Mais antigo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line border-y border-line">
            {rows.map((r) => (
              <tr key={r.stage}>
                <td className="h-9">
                  <span className="flex items-center gap-2">
                    <StageGlyph stage={r.stage} /> {r.label}
                  </span>
                </td>
                <td className="h-9 pr-6">
                  {r.medianDays === null ? (
                    <span className="text-xs text-ink-faint">sem dados</span>
                  ) : (
                    <span className="flex items-center gap-2" title={`Mediana de ${r.samples} ${r.samples === 1 ? "conteúdo" : "conteúdos"}`}>
                      <span className="h-1 rounded-full bg-[var(--color-exp-3)]" style={{ width: `${Math.max(4, (r.medianDays / max) * 120)}px` }} />
                      <span className="text-xs tabular text-ink-muted">
                        {r.medianDays.toLocaleString("pt-BR")} {r.medianDays === 1 ? "dia" : "dias"}
                      </span>
                    </span>
                  )}
                </td>
                <td className="h-9 text-right text-xs tabular text-ink-muted">{r.current || "–"}</td>
                <td className="h-9 text-right text-xs tabular text-ink-muted">
                  {r.oldestCurrentDays === null ? "–" : r.oldestCurrentDays === 0 ? "hoje" : `há ${r.oldestCurrentDays} ${r.oldestCurrentDays === 1 ? "dia" : "dias"}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

// ─── Page ───────────────────────────────────────────────────────────────────

function TimeByKind({ m }: { m: PeriodMetrics }) {
  const entries = SESSION_KINDS.map((k) => ({ ...k, minutes: m.minutesByKind[k.id] ?? 0 })).filter((k) => k.minutes > 0);
  const max = Math.max(1, ...entries.map((e) => e.minutes));
  if (entries.length === 0) return <p className="px-2 text-sm text-ink-faint">Nenhuma sessão registrada neste período.</p>;
  return (
    <ul className="space-y-1.5">
      {entries
        .sort((a, b) => b.minutes - a.minutes)
        .map((e) => (
          <li key={e.id} className="grid grid-cols-[112px_minmax(0,1fr)_72px] items-center gap-3 text-sm">
            <span className="truncate text-ink-muted">{e.label}</span>
            <span className="h-1.5 overflow-hidden rounded-full bg-[var(--color-exp-0)]">
              <span className="block h-full rounded-full bg-[var(--color-exp-3)]" style={{ width: `${(e.minutes / max) * 100}%` }} />
            </span>
            <span className="text-right text-xs tabular text-ink-muted">{durationLabel(e.minutes)}</span>
          </li>
        ))}
    </ul>
  );
}

export function Productivity() {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const weekStartsOn = settings["general.weekStartsOn"];
  const [kind, setKind] = useState<PeriodKind>("week");
  const [back, setBack] = useState(0);
  const today = zonedDate(session.now(), session.tz());

  const period = useMemo(() => {
    let p: Period = periodContaining(today, kind, weekStartsOn);
    for (let i = 0; i < back; i++) p = previousPeriod(p, weekStartsOn);
    return p;
  }, [today, kind, back, weekStartsOn]);
  const before = useMemo(() => previousPeriod(period, weekStartsOn), [period, weekStartsOn]);

  const now = useQuery({ queryKey: [...qk.productivity, "measure", period.start, period.end], queryFn: () => measure(session, period.start, period.end), ...live });
  const prev = useQuery({ queryKey: [...qk.productivity, "measure", before.start, before.end], queryFn: () => measure(session, before.start, before.end), ...live });
  const sessions = useQuery({
    queryKey: [...qk.productivity, "sessions", period.start, period.end],
    queryFn: () => listWorkSessions(session, period.start, period.end),
    ...live,
  });
  const waiting = useQuery({ queryKey: [...qk.productivity, "backlog"], queryFn: () => backlog(session), ...live });

  const m = now.data;
  const p = prev.data;
  const fig = (pick: (x: PeriodMetrics) => number) => ({ value: m ? pick(m) : 0, before: p ? pick(p) : 0 });

  async function removeSession(id: string) {
    try {
      await removeWorkSession(session, id);
      await invalidate("productivity", "activities");
      toast.ok("Sessão removida", {
        label: "Desfazer",
        run: async () => {
          await restoreWorkSession(session, id);
          await invalidate("productivity", "activities");
        },
      });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const figures = [
    { label: "Publicações", ...fig((x) => x.contentPublished) },
    { label: "Conteúdos produzidos", ...fig((x) => x.contentProduced) },
    { label: "Roteiros concluídos", ...fig((x) => x.scriptsWritten) },
    { label: "Ideias registradas", ...fig((x) => x.ideasCreated) },
    { label: "Dias ativos", ...fig((x) => x.activeDays) },
  ];
  const minutes = fig((x) => x.workMinutes);

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Produtividade">
        <Button variant="primary" icon={<Timer size={14} />} onClick={() => openDialog("log-session", { date: back === 0 ? undefined : addDaysTo(period.end, -1) })}>
          Registrar sessão
        </Button>
      </PageHeader>

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1080px] px-8 pt-8 pb-12">
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <h2 className="condensed text-[28px] leading-none font-semibold tracking-[-0.02em] first-letter:uppercase">{periodLabel(period)}</h2>
            <span className="text-xs text-ink-faint">{back === 0 ? (kind === "week" ? "esta semana" : "este mês") : ""}</span>
            <div className="ml-auto flex items-center gap-1">
              <IconButton label={kind === "week" ? "Semana anterior" : "Mês anterior"} onClick={() => setBack((b) => b + 1)}>
                <ChevronLeft size={14} />
              </IconButton>
              <IconButton label={kind === "week" ? "Próxima semana" : "Próximo mês"} onClick={() => setBack((b) => Math.max(0, b - 1))} disabled={back === 0}>
                <ChevronRight size={14} />
              </IconButton>
              {back > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setBack(0)}>
                  Hoje
                </Button>
              )}
              <div role="radiogroup" aria-label="Período" className="ml-2 flex rounded-ctl border border-line p-0.5">
                {(["week", "month"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={kind === k}
                    onClick={() => {
                      setKind(k);
                      setBack(0);
                    }}
                    className={cn("h-[24px] rounded-[4px] px-2.5 text-xs transition-colors", kind === k ? "bg-active text-ink" : "text-ink-faint hover:text-ink-muted")}
                  >
                    {k === "week" ? "Semana" : "Mês"}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <section
            aria-label="Números do período"
            className="flex divide-x divide-line border-y border-line py-5 max-md:grid max-md:grid-cols-3 max-md:gap-y-5 max-md:divide-x-0"
          >
            {figures.map((f) => (
              <Figure key={f.label} value={f.value.toLocaleString("pt-BR")} label={f.label} delta={<Delta now={f.value} before={f.before} />} />
            ))}
            <Figure
              value={`${hours(minutes.value)} h`}
              label={`Em ${m?.workSessions ?? 0} ${m?.workSessions === 1 ? "sessão" : "sessões"}`}
              delta={
                minutes.value === 0 && minutes.before === 0 ? (
                  <span className="text-ink-faint">—</span>
                ) : (
                  <span className="text-ink-faint tabular">
                    {minutes.value === minutes.before
                      ? "igual ao anterior"
                      : `${minutes.value > minutes.before ? "+" : "−"}${hours(Math.abs(minutes.value - minutes.before))} h vs. anterior`}
                  </span>
                )
              }
            />
          </section>

          <div className="mt-9 grid gap-10 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-10">
              <GoalsSection />
              <InsightsSection />
              <StageTimesSection />
            </div>

            <aside className="space-y-8">
              <section aria-labelledby="time-title">
                <SectionTitle id="time-title">Onde foi o seu tempo</SectionTitle>
                {m && <TimeByKind m={m} />}
              </section>

              <section aria-labelledby="sessions-title">
                <SectionTitle id="sessions-title" aside={<span className="text-xs text-ink-faint tabular">{sessions.data?.length ?? 0}</span>}>
                  Sessões do período
                </SectionTitle>
                {sessions.data && sessions.data.length > 0 ? (
                  <ul>
                    {sessions.data.map((w) => (
                      <li key={w.id} className="group flex h-9 items-center gap-2 rounded-ctl px-2 hover:bg-hover">
                        <span className="w-12 shrink-0 text-xs tabular text-ink-faint">
                          {w.date.slice(8)}/{w.date.slice(5, 7)}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm" title={w.note || undefined}>
                          {SESSION_KIND_LABEL[w.kind]}
                          {w.contentTitle && <span className="text-ink-faint"> · {w.contentTitle}</span>}
                        </span>
                        <span className="shrink-0 text-xs tabular text-ink-muted">{durationLabel(w.minutes)}</span>
                        <IconButton label="Remover sessão" onClick={() => void removeSession(w.id)} className="opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 focus-visible:opacity-100">
                          <Trash2 size={13} />
                        </IconButton>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="px-2 text-sm text-ink-faint">Registre o tempo que dedicou a roteiro, gravação, edição e o resto. Só você vê esses números.</p>
                )}
              </section>

              <section aria-labelledby="now-title">
                <SectionTitle id="now-title">Esperando por você</SectionTitle>
                <ul className="text-sm">
                  {[
                    { label: "Ideias aprovadas", n: waiting.data?.approvedIdeas, go: () => navigate({ module: "ideavault" }) },
                    { label: "Conteúdos em produção", n: waiting.data?.inProduction, go: () => navigate({ module: "production" }) },
                    { label: "Subtarefas pendentes", n: waiting.data?.pendingTasks, go: () => navigate({ module: "production" }) },
                    { label: "Com data marcada", n: waiting.data?.scheduledAhead, go: () => navigate({ module: "calendar" }) },
                  ].map((r) => (
                    <li key={r.label}>
                      <button type="button" onClick={r.go} className="flex h-8 w-full items-center rounded-ctl px-2 text-left text-ink-muted hover:bg-hover hover:text-ink">
                        <span className="flex-1">{r.label}</span>
                        <span className="tabular text-ink">{r.n ?? "–"}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}
