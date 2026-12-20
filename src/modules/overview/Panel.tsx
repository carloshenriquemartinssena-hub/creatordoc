import { useId, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Clapperboard, Flame, Lightbulb, Upload, X } from "lucide-react";
import { openDialog } from "@/app/actions";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useApp } from "@/app/session-context";
import { IconButton } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { fmt, parseLocalDate } from "@/lib/time";
import { PLATFORM_LABEL, PLATFORMS, STAGE_LABEL, STAGES, type Stage } from "@/services/repos/content";
import { firstSteps, lastWeeks, pipelineCounts, WORKING_STAGES, type FirstStepId, type WeekBar } from "@/services/repos/dashboard";
import { saveSetting } from "@/services/repos/settings";

/**
 * The visual half of the Overview: four figures with their 12-week trend, the
 * weekly rhythm, where each content is and the first steps. Colors follow the
 * three kinds of work everywhere: ideas (amber), production (blue), published (green).
 */

const SERIES = [
  { key: "ideas", label: "Ideias", color: "var(--color-chart-ideas)" },
  { key: "production", label: "Em produção", color: "var(--color-chart-production)" },
  { key: "published", label: "Publicados", color: "var(--color-chart-published)" },
] as const;

type SeriesKey = (typeof SERIES)[number]["key"];

function phaseColor(stage: Stage): string {
  if (stage === "backlog" || stage === "approved") return "var(--color-chart-ideas)";
  if (stage === "ready" || stage === "published") return "var(--color-chart-published)";
  return "var(--color-chart-production)";
}

function Sparkline({ values, color, label }: { values: number[]; color: string; label: string }) {
  const w = 96;
  const h = 28;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => [i * step, h - 3 - (v / max) * (h - 6)] as const);
  const last = pts.at(-1)!;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="shrink-0 overflow-visible max-sm:hidden">
      <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r={3} fill={color} stroke="var(--color-canvas)" strokeWidth={2} />
    </svg>
  );
}

function Tile({
  icon,
  color,
  value,
  label,
  sub,
  chart,
  onClick,
}: {
  icon: ReactNode;
  color: string;
  value: number | string;
  label: string;
  sub: ReactNode;
  chart?: ReactNode;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex min-w-0 flex-col gap-3 rounded-panel border border-line bg-raised/40 p-4 text-left max-sm:p-3 transition-colors hover:border-line-hover"
    >
      <div className="flex items-center gap-2">
        <span className="grid size-7 place-items-center rounded-ctl" style={{ background: `color-mix(in srgb, ${color} 18%, transparent)`, color }}>
          {icon}
        </span>
        <span className="text-sm text-ink-muted">{label}</span>
      </div>
      <div>
        <div className="flex items-end justify-between gap-3">
          <div className="condensed text-[34px] leading-none font-semibold tabular tracking-[-0.02em]">{value}</div>
          {chart}
        </div>
        <div className="mt-1.5 truncate text-xs text-ink-faint">{sub}</div>
      </div>
    </button>
  );
}

function plus(n: number, when: string) {
  return n === 0 ? `nada novo ${when}` : `+${n} ${when}`;
}

export function KpiRow({
  bars,
  totals,
  streak,
}: {
  bars: WeekBar[];
  totals: { ideas: number; contentPublished: number } | undefined;
  streak: { current: number; best: number };
}) {
  const { session } = useApp();
  const pipeline = useQuery({ queryKey: [...qk.content, "pipeline"], queryFn: () => pipelineCounts(session) });
  const working = pipeline.data ? WORKING_STAGES.reduce((a, st) => a + pipeline.data.byStage[st], 0) : null;
  const series = (k: SeriesKey) => bars.map((b) => b[k]);
  return (
    <section aria-label="Números principais" className="grid grid-cols-4 gap-3 max-lg:grid-cols-2">
      <Tile
        icon={<Lightbulb size={15} />}
        color={SERIES[0].color}
        value={totals?.ideas ?? "–"}
        label="Ideias"
        sub={plus(lastWeeks(bars, "ideas"), "esta semana")}
        chart={<Sparkline values={series("ideas")} color={SERIES[0].color} label="Ideias criadas por semana, últimas 12 semanas" />}
        onClick={() => navigate({ module: "ideavault" })}
      />
      <Tile
        icon={<Clapperboard size={15} />}
        color={SERIES[1].color}
        value={working ?? "–"}
        label="Em produção agora"
        sub={plus(lastWeeks(bars, "production"), "esta semana")}
        chart={<Sparkline values={series("production")} color={SERIES[1].color} label="Conteúdos que entraram em produção por semana" />}
        onClick={() => navigate({ module: "production" })}
      />
      <Tile
        icon={<Upload size={15} />}
        color={SERIES[2].color}
        value={totals?.contentPublished ?? "–"}
        label="Publicados"
        sub={plus(lastWeeks(bars, "published", 4), "em 4 semanas")}
        chart={<Sparkline values={series("published")} color={SERIES[2].color} label="Conteúdos publicados por semana" />}
        onClick={() => navigate({ module: "calendar" })}
      />
      <Tile
        icon={<Flame size={15} />}
        color="var(--color-tally)"
        value={streak.current}
        label={streak.current === 1 ? "Dia seguido" : "Dias seguidos"}
        sub={`Melhor sequência: ${streak.best}`}
        onClick={() => openDialog("log-activity")}
      />
    </section>
  );
}

/** Stacked columns of the last 12 weeks, with a legend and a tooltip per week. */
export function RhythmChart({ bars }: { bars: WeekBar[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const titleId = useId();
  const totals = bars.map((b) => b.ideas + b.production + b.published);
  const max = Math.max(...totals);
  const top = max <= 4 ? 4 : Math.ceil(max / 4) * 4;
  const empty = max === 0;
  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col rounded-panel border border-line p-4">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 id={titleId} className="text-sm font-semibold">
          Ritmo das últimas 12 semanas
        </h2>
        <ul className="ml-auto flex gap-3 text-xs text-ink-muted" aria-label="Legenda">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-[3px]" style={{ background: s.color }} aria-hidden />
              {s.label}
            </li>
          ))}
        </ul>
      </div>
      <div className="relative flex min-h-[160px] flex-1 gap-1.5 border-b border-line pl-6">
        {/* Recessive scale: top and middle values only. */}
        <span className="absolute top-0 left-0 text-[10px] leading-none text-ink-faint tabular">{top}</span>
        <span className="absolute top-1/2 left-0 -translate-y-1/2 text-[10px] leading-none text-ink-faint tabular">{top / 2}</span>
        <span className="pointer-events-none absolute inset-x-0 top-0 ml-6 border-t border-dashed border-line" aria-hidden />
        <span className="pointer-events-none absolute inset-x-0 top-1/2 ml-6 border-t border-dashed border-line" aria-hidden />
        {bars.map((b, i) => {
          const label = `Semana de ${fmt.dateShort(parseLocalDate(b.start))}: ${b.ideas} ideias, ${b.production} em produção, ${b.published} publicados`;
          return (
            <button
              key={b.start}
              type="button"
              aria-label={label}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              className={cn("relative flex h-full min-w-0 flex-1 flex-col-reverse gap-[2px] rounded-t-[4px] outline-offset-2", hover === i && "bg-hover/60")}
            >
              {SERIES.map((s, si) => {
                const v = b[s.key];
                if (!v) return null;
                const topmost = SERIES.slice(si + 1).every((o) => !b[o.key]);
                return (
                  <span
                    key={s.key}
                    className={cn("block w-full", topmost && "rounded-t-[4px]")}
                    style={{ height: `calc(${(v / top) * 100}% - 2px)`, background: s.color, minHeight: 3 }}
                  />
                );
              })}
            </button>
          );
        })}
        {hover != null && (
          <div
            role="tooltip"
            className="pointer-events-none absolute -top-2 z-10 w-max -translate-x-1/2 -translate-y-full rounded-ctl border border-line-strong bg-raised px-3 py-2 text-xs shadow-float"
            style={{ left: `calc(1.5rem + (100% - 1.5rem) * ${(hover + 0.5) / bars.length})` }}
          >
            <div className="mb-1 text-ink-muted">Semana de {fmt.dateShort(parseLocalDate(bars[hover]!.start))}</div>
            {SERIES.map((s) => (
              <div key={s.key} className="flex items-center gap-2">
                <span className="size-2 rounded-[2px]" style={{ background: s.color }} aria-hidden />
                <span className="text-ink-muted">{s.label}</span>
                <span className="ml-auto pl-3 text-ink tabular">{bars[hover]![s.key]}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="mt-1.5 flex gap-1.5 pl-6 text-[10px] text-ink-faint">
        {bars.map((b, i) => (
          <span key={b.start} className={cn("flex min-w-0 flex-1 justify-center whitespace-nowrap tabular", i === bars.length - 1 && "justify-end")}>
            {i === bars.length - 1 ? "Agora" : i % 3 === 2 ? dayMonth(b.start) : ""}
          </span>
        ))}
      </div>
      {empty && <p className="mt-3 text-xs text-ink-faint">As colunas sobem conforme você cria ideias, produz e publica.</p>}
    </section>
  );
}

/** "13/12", short enough for 12 columns on a phone. */
function dayMonth(date: string): string {
  const [, m, d] = date.split("-");
  return `${Number(d)}/${Number(m)}`;
}

function MeterRow({ label, value, max, color, onClick }: { label: string; value: number; max: number; color: string; onClick?: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="grid w-full grid-cols-[112px_minmax(0,1fr)_28px] items-center gap-2.5 rounded-ctl px-1.5 py-1 text-left hover:bg-hover">
        <span className="truncate text-xs text-ink-muted">{label}</span>
        <span className="h-2.5 rounded-full bg-lane">
          {value > 0 && (
            <span className="block h-full rounded-full" style={{ width: `${Math.max(4, (value / Math.max(1, max)) * 100)}%`, background: color }} />
          )}
        </span>
        <span className="text-right text-xs text-ink tabular">{value}</span>
      </button>
    </li>
  );
}

/** Where every live content sits on the board, and for which platform. */
export function PipelinePanel() {
  const { session } = useApp();
  const pipeline = useQuery({ queryKey: [...qk.content, "pipeline"], queryFn: () => pipelineCounts(session) });
  const p = pipeline.data;
  const stageMax = p ? Math.max(...Object.values(p.byStage)) : 0;
  const platformMax = p ? Math.max(p.noPlatform, ...Object.values(p.byPlatform)) : 0;
  return (
    <section aria-labelledby="pipeline-title" className="min-w-0 rounded-panel border border-line p-4">
      <h2 id="pipeline-title" className="mb-2 text-sm font-semibold">
        Onde está cada conteúdo
      </h2>
      <ul>
        {STAGES.map((st) => (
          <MeterRow
            key={st}
            label={STAGE_LABEL[st]}
            value={p?.byStage[st] ?? 0}
            max={stageMax}
            color={phaseColor(st)}
            onClick={() => navigate({ module: "production" })}
          />
        ))}
      </ul>
      <h3 className="mt-4 mb-1 text-xs font-medium text-ink-muted">Por plataforma</h3>
      <ul>
        {PLATFORMS.map((pl) => (
          <MeterRow
            key={pl}
            label={PLATFORM_LABEL[pl]}
            value={p?.byPlatform[pl] ?? 0}
            max={platformMax}
            color={`var(--color-${pl === "youtube" ? "yt" : pl === "tiktok" ? "tt" : "ig"})`}
            onClick={() => navigate({ module: "production" })}
          />
        ))}
        {!!p?.noPlatform && <MeterRow label="Sem plataforma" value={p.noPlatform} max={platformMax} color="var(--color-st-new)" />}
      </ul>
    </section>
  );
}

const STEP_INFO: Record<FirstStepId, { label: string; action: string; run: () => void }> = {
  profile: { label: "Preencher o perfil", action: "Começar", run: () => navigate({ module: "settings", item: "profile" }) },
  idea: { label: "Anotar uma ideia", action: "Começar", run: () => openDialog("new-idea") },
  content: { label: "Criar um conteúdo", action: "Começar", run: () => openDialog("new-content") },
  date: { label: "Dar uma data no calendário", action: "Começar", run: () => navigate({ module: "calendar" }) },
  preflight: { label: "Revisar no Preflight", action: "Começar", run: () => navigate({ module: "preflight" }) },
  published: { label: "Publicar um conteúdo", action: "Começar", run: () => navigate({ module: "production" }) },
};

/** Six steps through the app, ticked from what is in the database. */
export function FirstSteps() {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const steps = useQuery({ queryKey: [...qk.stats, "first-steps"], queryFn: () => firstSteps(session) });
  if (!steps.data || settings["onboarding.firstStepsDismissed"]) return null;
  const done = steps.data.filter((s) => s.done).length;
  if (done === steps.data.length) return null;
  const next = steps.data.find((s) => !s.done)!;
  const pct = Math.round((done / steps.data.length) * 100);
  return (
    <section aria-labelledby="steps-title" className="rounded-panel border border-tally/40 bg-tally-soft p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id="steps-title" className="text-sm font-semibold">
          Primeiros passos
        </h2>
        <span className="text-xs text-ink-muted tabular">
          {done} de {steps.data.length}
        </span>
        <span className="h-2 min-w-[120px] flex-1 rounded-full bg-lane max-sm:order-last max-sm:basis-full" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Progresso">
          <span className="block h-full rounded-full bg-tally" style={{ width: `${Math.max(pct, 3)}%` }} />
        </span>
        <IconButton
          className="ml-auto"
          label="Esconder primeiros passos"
          onClick={async () => {
            await saveSetting(session, "onboarding.firstStepsDismissed", true);
            await invalidate("settings");
          }}
        >
          <X size={14} />
        </IconButton>
      </div>
      <ol className="mt-3 grid grid-cols-3 gap-2 max-lg:grid-cols-2 max-sm:grid-cols-1">
        {steps.data.map((s, i) => {
          const info = STEP_INFO[s.id];
          const isNext = s.id === next.id;
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={info.run}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-ctl border px-3 py-2 text-left text-sm transition-colors",
                  s.done ? "border-transparent text-ink-faint" : isNext ? "border-tally bg-canvas text-ink" : "border-line bg-canvas/60 text-ink-muted hover:text-ink",
                )}
              >
                <span
                  className={cn(
                    "grid size-5 shrink-0 place-items-center rounded-full text-[11px] tabular",
                    s.done ? "bg-ok text-canvas" : isNext ? "bg-tally text-tally-ink" : "border border-line-strong",
                  )}
                  aria-hidden
                >
                  {s.done ? <Check size={12} strokeWidth={3} /> : i + 1}
                </span>
                <span className={cn("min-w-0 flex-1 truncate", s.done && "line-through")}>{info.label}</span>
                {isNext && <span className="shrink-0 text-xs font-medium text-tally">{info.action}</span>}
                <span className="sr-only">{s.done ? "(feito)" : "(a fazer)"}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
