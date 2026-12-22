import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity as ActivityIcon, Clapperboard, CircleDot, Lightbulb, Plus, Share2, Timer, Trash2, Upload, X } from "lucide-react";
import { openDialog } from "@/app/actions";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { IdeaStatusGlyph } from "@/components/ui/Glyph";
import { Kbd } from "@/components/ui/Kbd";
import { errorMessage, toast } from "@/components/ui/Toast";
import { PageHeader } from "@/layouts/PageHeader";
import { cn } from "@/lib/cn";
import { addDays, fmt, localDate, parseLocalDate } from "@/lib/time";
import {
  ACTIVITY_LABEL,
  activitiesOn,
  allActiveDates,
  dailyCounts,
  recentActivities,
  removeActivity,
  type Activity,
  type FeedType,
} from "@/services/repos/activities";
import { removeWorkSession, restoreWorkSession } from "@/services/repos/productivity";
import { listIdeas } from "@/services/repos/ideas";
import { calendarDate, calendarMinutes, listAgenda } from "@/services/repos/content";
import { ContentStatusGlyph } from "@/components/ui/Glyph";
import { minutesLabel } from "@/lib/zoned";
import { libraryTotals } from "@/services/repos/stats";
import { buildHeatmap, periodSummary, streaks } from "./heatmap";
import { HeatLegend, HeatmapView } from "./HeatmapView";
import { FirstSteps, KpiRow, PipelinePanel, RhythmChart } from "./Panel";
import { QuickCreateHint } from "@/modules/quick/QuickCreateDialog";
import { IdeaOfTheDayStrip } from "@/modules/suggestions/Suggestions";
import { weeklyRhythm } from "@/services/repos/dashboard";

const TYPE_ICON: Record<FeedType, typeof Lightbulb> = {
  idea_created: Lightbulb,
  content_in_production: Clapperboard,
  content_published: Upload,
  content_distributed: Share2,
  manual: CircleDot,
  work_session: Timer,
};

type Filter = Exclude<FeedType, "manual"> | "all";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Tudo" },
  { id: "idea_created", label: "Ideias" },
  { id: "content_in_production", label: "Produção" },
  { id: "content_published", label: "Publicação" },
  { id: "content_distributed", label: "Distribuição" },
  { id: "work_session", label: "Sessões" },
];

function Delta({ now, before, unit }: { now: number; before: number; unit: string }) {
  const diff = now - before;
  return (
    <span className="tabular">
      <span className="text-ink">{now}</span> {unit}
      <span className="text-ink-faint">
        {" "}
        ({diff === 0 ? "igual ao anterior" : `${diff > 0 ? "+" : "−"}${Math.abs(diff)} vs. anterior`})
      </span>
    </span>
  );
}

function dayHeading(date: string): string {
  const today = localDate();
  if (date === today) return "Hoje";
  if (date === localDate(addDays(parseLocalDate(today), -1))) return "Ontem";
  return fmt.longDay(parseLocalDate(date));
}

function ActivityRow({ a, onRemove }: { a: Activity; onRemove?: () => void }) {
  const Icon = TYPE_ICON[a.type];
  const clickable = a.entityId && (a.entityType === "idea" || a.entityType === "content");
  return (
    <li className="group flex h-9 items-center gap-3 rounded-ctl px-2 hover:bg-hover">
      <Icon size={14} strokeWidth={1.75} className="shrink-0 text-ink-faint" />
      {clickable ? (
        <button
          type="button"
          onClick={() => navigate({ module: a.entityType === "idea" ? "ideavault" : "production", item: a.entityId! })}
          className="min-w-0 truncate text-left text-sm text-ink hover:underline"
        >
          {a.title}
        </button>
      ) : (
        <span className="min-w-0 truncate text-sm text-ink">{a.title}</span>
      )}
      <span className="shrink-0 text-xs text-ink-faint">{ACTIVITY_LABEL[a.type]}</span>
      <span className="ml-auto shrink-0 text-xs text-ink-faint tabular">{a.timeKnown ? fmt.time(a.occurredAt) : ""}</span>
      {onRemove ? (
        <IconButton label="Remover registro" onClick={onRemove} className="opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 focus-visible:opacity-100">
          <Trash2 size={13} />
        </IconButton>
      ) : (
        // Same width as the remove button, so every row's time lines up.
        <span className="size-[26px] shrink-0" aria-hidden />
      )}
    </li>
  );
}

export function Overview() {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const weekStartsOn = settings["general.weekStartsOn"];
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const today = new Date(session.now());
  const from = localDate(addDays(today, -372));

  const counts = useQuery({ queryKey: [...qk.activities, "daily", from], queryFn: () => dailyCounts(session, from) });
  const active = useQuery({ queryKey: [...qk.activities, "active-dates"], queryFn: () => allActiveDates(session) });
  const totals = useQuery({ queryKey: [...qk.stats, "totals"], queryFn: () => libraryTotals(session) });
  const recent = useQuery({ queryKey: [...qk.activities, "recent"], queryFn: () => recentActivities(session, 30) });
  const day = useQuery({
    queryKey: [...qk.activities, "day", selected],
    queryFn: () => activitiesOn(session, selected!),
    enabled: !!selected,
  });
  const approved = useQuery({
    queryKey: [...qk.ideas, "approved"],
    queryFn: () => listIdeas(session, { view: "approved" }),
  });
  const upcoming = useQuery({
    queryKey: [...qk.content, "agenda", localDate(today), "upcoming", null],
    queryFn: () => listAgenda(session, localDate(today), "upcoming"),
  });

  const all = counts.data ?? [];
  const heatmap = useMemo(
    () => buildHeatmap(filter === "all" ? all : all.filter((c) => c.type === filter), today, weekStartsOn),
    [all, filter, weekStartsOn, localDate(today)],
  );
  const overall = useMemo(() => buildHeatmap(all, today, weekStartsOn), [all, weekStartsOn]);
  const streak = streaks(active.data ?? [], today);
  const period = periodSummary(all, today, weekStartsOn);
  const isEmpty = counts.isSuccess && overall.total === 0;
  const rhythm = useMemo(() => weeklyRhythm(all, today, weekStartsOn), [all, weekStartsOn, localDate(today)]);

  async function remove(a: Activity) {
    try {
      if (a.entityType === "session") {
        await removeWorkSession(session, a.id);
        await invalidate("activities", "productivity");
        toast.ok("Sessão removida", {
          label: "Desfazer",
          run: async () => {
            await restoreWorkSession(session, a.id);
            await invalidate("activities", "productivity");
          },
        });
        return;
      }
      await removeActivity(session, a.id);
      await invalidate("activities");
      toast.ok("Registro removido");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const feed = selected ? (day.data ?? []) : (recent.data ?? []);
  const grouped = useMemo(() => {
    const g: { date: string; items: Activity[] }[] = [];
    for (const a of feed) {
      const last = g.at(-1);
      if (last?.date === a.localDate) last.items.push(a);
      else g.push({ date: a.localDate, items: [a] });
    }
    return g;
  }, [feed]);

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Overview">
        <Button icon={<ActivityIcon size={14} />} onClick={() => openDialog("log-activity")}>
          Registrar atividade
        </Button>
        <Button icon={<Plus size={14} />} onClick={() => openDialog("new-idea")}>
          Nova ideia
        </Button>
        <Button variant="primary" icon={<Clapperboard size={14} />} onClick={() => openDialog("quick-create")}>
          Criação rápida
        </Button>
      </PageHeader>

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1080px] px-8 pt-8 pb-12 max-md:px-4 max-md:pt-5">
          <div className="space-y-4">
            {totals.data && totals.data.contentPublished === 0 && <QuickCreateHint onStart={() => openDialog("quick-create")} />}
            <FirstSteps />
            <IdeaOfTheDayStrip />
            {!isEmpty && (
              <>
                <KpiRow bars={rhythm} totals={totals.data} streak={streak} />
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
                  <RhythmChart bars={rhythm} />
                  <PipelinePanel />
                </div>
              </>
            )}
          </div>

          {/* Someone just starting sees only what to do; charts come with data. */}
          {isEmpty && (
            <div className="mt-6 flex flex-wrap items-center gap-4 rounded-panel border border-dashed border-line-strong px-5 py-4">
              <p className="min-w-[220px] flex-1 text-sm text-ink-muted">
                O seu ritmo, o mapa do ano e as próximas publicações aparecem aqui assim que você criar a primeira ideia ou o primeiro conteúdo.
              </p>
              <div className="ml-auto flex flex-wrap gap-2">
                <Button onClick={() => openDialog("new-idea")}>Criar primeira ideia</Button>
              </div>
            </div>
          )}

          {!isEmpty && (
          <>

          {/* Contributions — the year at a glance */}
          <section aria-labelledby="contrib-title" className="mt-10">
            <div className="mb-5 flex flex-wrap items-end gap-x-6 gap-y-3">
              <h2 id="contrib-title" className="flex items-baseline gap-3">
                <span className="condensed text-[40px] leading-none font-semibold tabular tracking-[-0.03em]">
                  {heatmap.total.toLocaleString("pt-BR")}
                </span>
                <span className="text-sm text-ink-muted">
                  {heatmap.total === 1 ? "contribuição" : "contribuições"} nos últimos 12 meses
                  {filter !== "all" && <span className="text-ink-faint"> · {FILTERS.find((f) => f.id === filter)!.label.toLowerCase()}</span>}
                </span>
              </h2>
              <div role="radiogroup" aria-label="Tipo de contribuição" className="ml-auto flex max-w-full overflow-x-auto rounded-ctl border border-line p-0.5 max-md:ml-0 max-md:[&>button]:shrink-0">
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="radio"
                    aria-checked={filter === f.id}
                    onClick={() => setFilter(f.id)}
                    className={cn(
                      "h-[24px] rounded-[4px] px-2.5 text-xs transition-colors",
                      filter === f.id ? "bg-active text-ink" : "text-ink-faint hover:text-ink-muted",
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pb-1 max-md:overflow-x-auto">
              <HeatmapView heatmap={heatmap} weekStartsOn={weekStartsOn} selected={selected} onSelect={setSelected} />
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 pl-7 text-xs text-ink-muted max-md:pl-0">
              <span>
                Semana: <Delta now={period.thisWeek} before={period.lastWeek} unit="" />
              </span>
              <span>
                Mês: <Delta now={period.thisMonth} before={period.lastMonth} unit="" />
              </span>
              <span className="tabular" title="Média das últimas 12 semanas">
                {period.ideasPerWeek.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ideias/semana
              </span>
              <span className="tabular" title="Média das últimas 12 semanas">
                {period.publishedPerWeek.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} publicações/semana
              </span>
              <span className="ml-auto">
                <HeatLegend />
              </span>
            </div>

          </section>


          <div className="mt-9 grid gap-10 lg:grid-cols-[minmax(0,1fr)_300px]">
            <section aria-labelledby="feed-title">
              <div className="mb-2 flex h-7 items-center gap-2">
                <h2 id="feed-title" className="text-sm font-semibold">
                  {selected ? fmt.longDay(parseLocalDate(selected)) : "Atividade recente"}
                </h2>
                {selected && (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => openDialog("log-activity", { date: selected })}>
                      Registrar neste dia
                    </Button>
                    <IconButton label="Voltar para atividade recente" onClick={() => setSelected(null)} className="ml-auto">
                      <X size={14} />
                    </IconButton>
                  </>
                )}
              </div>
              {feed.length === 0 ? (
                <p className="rounded-panel border border-line px-4 py-6 text-sm text-ink-faint">
                  {selected ? "Nenhuma atividade neste dia." : "Suas atividades aparecem aqui assim que você criar uma ideia ou registrar um trabalho."}
                </p>
              ) : (
                <div className="space-y-4">
                  {grouped.map((g) => (
                    <div key={g.date}>
                      {!selected && <div className="mb-1 px-2 text-xs text-ink-faint first-letter:uppercase">{dayHeading(g.date)}</div>}
                      <ul>
                        {g.items.map((a) => (
                          <ActivityRow
                            key={a.id}
                            a={a}
                            onRemove={!a.entityId || a.entityType === "session" ? () => void remove(a) : undefined}
                          />
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <aside className="space-y-8">
              <section aria-labelledby="next-title">
                <div className="mb-2 flex h-7 items-center">
                  <h2 id="next-title" className="text-sm font-semibold">
                    Próximas publicações
                  </h2>
                  <button
                    type="button"
                    onClick={() => navigate({ module: "calendar" })}
                    className="ml-auto text-xs text-ink-faint hover:text-ink"
                  >
                    Abrir calendário
                  </button>
                </div>
                {upcoming.data && upcoming.data.filter((c) => c.status !== "cancelled").length > 0 ? (
                  <ul>
                    {upcoming.data
                      .filter((c) => c.status !== "cancelled")
                      .slice(0, 5)
                      .map((c) => {
                        const d = calendarDate(c)!;
                        const m = calendarMinutes(c);
                        return (
                          <li key={c.id}>
                            <button
                              type="button"
                              onClick={() => navigate({ module: "calendar", item: c.id })}
                              className="flex h-8 w-full items-center gap-2.5 rounded-ctl px-2 text-left text-sm hover:bg-hover"
                            >
                              <ContentStatusGlyph status={c.status} />
                              <span className="min-w-0 flex-1 truncate">{c.title}</span>
                              <span className="shrink-0 text-xs text-ink-faint tabular">
                                {dayHeading(d) === "Hoje" ? "Hoje" : fmt.dateShort(parseLocalDate(d))}
                                {m != null && `, ${minutesLabel(m)}`}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                  </ul>
                ) : (
                  <p className="px-2 text-sm text-ink-faint">Nada agendado. Dê uma data aos seus conteúdos no calendário.</p>
                )}
              </section>

              <section aria-labelledby="ready-title">
                <div className="mb-2 flex h-7 items-center">
                  <h2 id="ready-title" className="text-sm font-semibold">
                    Ideias aprovadas
                  </h2>
                  <span className="ml-2 text-xs text-ink-faint tabular">{approved.data?.length ?? 0}</span>
                </div>
                {approved.data && approved.data.length > 0 ? (
                  <ul>
                    {approved.data.slice(0, 6).map((i) => (
                      <li key={i.id}>
                        <button
                          type="button"
                          onClick={() => navigate({ module: "ideavault", item: i.id })}
                          className="flex h-8 w-full items-center gap-2.5 rounded-ctl px-2 text-left text-sm hover:bg-hover"
                        >
                          <IdeaStatusGlyph status={i.status} />
                          <span className="truncate">{i.title}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="px-2 text-sm text-ink-faint">Aprove ideias no IdeaVault para vê-las aqui.</p>
                )}
              </section>

              <section aria-labelledby="quick-title">
                <h2 id="quick-title" className="mb-2 flex h-7 items-center text-sm font-semibold">
                  Ações rápidas
                </h2>
                <ul className="text-sm">
                  {[
                    { label: "Nova ideia", hint: "N", run: () => openDialog("new-idea") },
                    { label: "Novo conteúdo", hint: "C", run: () => openDialog("new-content") },
                    { label: "Registrar atividade", run: () => openDialog("log-activity") },
                    { label: "Abrir calendário", run: () => navigate({ module: "calendar" }) },
                    { label: "Abrir Production Board", run: () => navigate({ module: "production" }) },
                  ].map((a) => (
                    <li key={a.label}>
                      <button
                        type="button"
                        onClick={a.run}
                        className="flex h-8 w-full items-center rounded-ctl px-2 text-left text-ink-muted hover:bg-hover hover:text-ink"
                      >
                        <span className="flex-1">{a.label}</span>
                        {a.hint && <Kbd>{a.hint}</Kbd>}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </aside>
          </div>
          </>
          )}
        </div>
      </div>
    </div>
  );
}
