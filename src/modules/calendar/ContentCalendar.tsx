import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Inbox, Plus } from "lucide-react";
import { openDialog } from "@/app/actions";
import { qk, useInvalidate } from "@/app/queries";
import { navigate, useRoute } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { ContentStatusGlyph, PriorityGlyph } from "@/components/ui/Glyph";
import { Kbd } from "@/components/ui/Kbd";
import { errorMessage, toast } from "@/components/ui/Toast";
import { hitTest, usePointerDrag } from "@/hooks/usePointerDrag";
import { PageHeader } from "@/layouts/PageHeader";
import { cn } from "@/lib/cn";
import { fmt, localDate, parseLocalDate } from "@/lib/time";
import { minutesLabel } from "@/lib/zoned";
import {
  calendarDate,
  getContent,
  listAgenda,
  listCalendar,
  listUnscheduled,
  scheduleContent,
  type ContentItem,
  type Platform,
  type Schedule,
} from "@/services/repos/content";
import { ContentInspector } from "../content/ContentInspector";
import { BestTimesBar, storeBestPlatform, storedBestPlatform, useBestTimes } from "./BestTimes";
import { PlatformFilter } from "../content/PlatformFilter";
import { periodLabel, step, visibleRange, type CalendarView } from "./dates";
import { AgendaView, HOUR_PX, MonthView, TimeGridView, type DropTarget } from "./views";
import { PhoneMonth, PhoneWeek } from "./phone";

const VIEWS: { id: CalendarView; label: string; key: string }[] = [
  { id: "month", label: "Mês", key: "M" },
  { id: "week", label: "Semana", key: "S" },
  { id: "day", label: "Dia", key: "D" },
  { id: "list", label: "Lista", key: "L" },
];

const VIEW_KEY = "creatordoc.calendar.view";

function storedView(): CalendarView {
  const v = typeof localStorage !== "undefined" ? localStorage.getItem(VIEW_KEY) : null;
  return VIEWS.some((x) => x.id === v) ? (v as CalendarView) : "month";
}

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (l) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", l);
      return () => m.removeEventListener("change", l);
    },
    () => window.matchMedia(query).matches,
  );
}

function resolveTarget(x: number, y: number, item: ContentItem): DropTarget | null {
  if (hitTest(x, y, "[data-drop-unscheduled]")) return item.schedule ? { kind: "unscheduled" } : null;
  const slot = hitTest(x, y, "[data-drop-slot]");
  if (slot) {
    const r = slot.getBoundingClientRect();
    const minutes = Math.max(0, Math.min(23 * 60 + 45, Math.floor(((y - r.top) / HOUR_PX) * 4) * 15));
    return { kind: "slot", date: slot.dataset.dropSlot!, minutes };
  }
  const cell = hitTest(x, y, "[data-drop-date]");
  if (cell) return { kind: "date", date: cell.dataset.dropDate!, minutes: cell.dataset.allDay !== undefined ? null : "keep" };
  return null;
}

function scheduleFor(item: ContentItem, t: DropTarget): Schedule | null {
  if (t.kind === "unscheduled") return null;
  const minutes = t.minutes === "keep" ? (item.schedule?.minutes ?? null) : (t.minutes ?? null);
  return { date: t.date!, minutes };
}

export function ContentCalendar() {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const route = useRoute();
  const selectedId = route.item ?? null;
  const weekStartsOn = settings["general.weekStartsOn"];
  const [now, setNow] = useState(() => session.now());
  const today = localDate(now);
  const [view, setViewState] = useState<CalendarView>(storedView);
  const [anchor, setAnchor] = useState(today);
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [bestPlatform, setBestPlatformState] = useState<Platform | null>(storedBestPlatform);
  const setBestPlatform = (p: Platform | null) => {
    setBestPlatformState(p);
    storeBestPlatform(p);
  };
  const best = useBestTimes(bestPlatform);
  const [direction, setDirection] = useState<"upcoming" | "past">("upcoming");
  // Phones start with the "Sem data" rail closed: it would take most of the screen.
  const [railOpen, setRailOpen] = useState(() => !window.matchMedia("(max-width: 767px)").matches);
  const [pending, setPending] = useState<{ id: string; schedule: Schedule | null } | null>(null);
  const wide = useMedia("(min-width: 1480px)");
  const phone = useMedia("(max-width: 767px)");

  useEffect(() => {
    const t = setInterval(() => setNow(session.now()), 60_000);
    return () => clearInterval(t);
  }, [session]);

  const setView = (v: CalendarView) => {
    setViewState(v);
    localStorage.setItem(VIEW_KEY, v);
  };

  const range = useMemo(() => visibleRange(view === "list" ? "month" : view, anchor, weekStartsOn), [view, anchor, weekStartsOn]);
  const filter = { platform: platform ?? undefined };
  const cal = useQuery({
    queryKey: [...qk.content, "calendar", range.from, range.to, platform],
    queryFn: () => listCalendar(session, range.from, range.to, filter),
    placeholderData: keepPreviousData,
    enabled: view !== "list",
  });
  const agenda = useQuery({
    queryKey: [...qk.content, "agenda", today, direction, platform],
    queryFn: () => listAgenda(session, today, direction, filter),
    enabled: view === "list",
  });
  const unscheduled = useQuery({
    queryKey: [...qk.content, "unscheduled", platform],
    queryFn: () => listUnscheduled(session, filter),
  });
  const selected = useQuery({
    queryKey: [...qk.content, "one", selectedId],
    queryFn: () => getContent(session, selectedId!),
    enabled: !!selectedId,
  });

  // Opening an item from elsewhere ("Ver no calendário") jumps to its day.
  const jumped = useRef<string | null>(null);
  useEffect(() => {
    const it = selected.data;
    if (!it || jumped.current === it.id) return;
    jumped.current = it.id;
    const d = calendarDate(it);
    if (d && (d < range.from || d > range.to) && view !== "list") setAnchor(d);
  }, [selected.data]);

  useEffect(() => setPending(null), [cal.data, unscheduled.data]);

  // Optimistic placement while the write is in flight.
  const items = useMemo(() => {
    let list = cal.data ?? [];
    if (pending) {
      const moving = list.find((i) => i.id === pending.id) ?? unscheduled.data?.find((i) => i.id === pending.id);
      list = list.filter((i) => i.id !== pending.id);
      if (moving && pending.schedule) list = [...list, { ...moving, schedule: pending.schedule }];
    }
    return list.filter((i) => {
      const d = calendarDate(i);
      return d && d >= range.from && d <= range.to;
    });
  }, [cal.data, unscheduled.data, pending, range]);
  const loose = useMemo(() => {
    let list = unscheduled.data ?? [];
    if (pending) {
      list = list.filter((i) => i.id !== pending.id);
      if (!pending.schedule) {
        const moving = cal.data?.find((i) => i.id === pending.id);
        if (moving) list = [{ ...moving, schedule: null }, ...list];
      }
    }
    return list;
  }, [unscheduled.data, cal.data, pending]);

  const reschedule = useCallback(
    async (item: ContentItem, schedule: Schedule | null) => {
      setPending({ id: item.id, schedule });
      try {
        await scheduleContent(session, item.id, schedule);
        await invalidate("content", "stats");
        toast.ok(
          schedule
            ? `Agendado para ${fmt.dateShort(parseLocalDate(schedule.date))}${schedule.minutes != null ? `, ${minutesLabel(schedule.minutes)}` : ""}`
            : "Data removida",
        );
      } catch (e) {
        setPending(null);
        toast.error(errorMessage(e));
      }
    },
    [session],
  );

  const { drag, start } = usePointerDrag<ContentItem, DropTarget>({
    resolve: resolveTarget,
    onDrop: (item, target) => {
      const next = scheduleFor(item, target);
      const same =
        (next === null && item.schedule === null) ||
        (next && item.schedule && next.date === item.schedule.date && next.minutes === item.schedule.minutes);
      if (!same) void reschedule(item, next);
    },
  });

  const open = useCallback((id: string) => navigate({ module: "calendar", item: id }), []);
  const showDay = useCallback((d: string) => {
    setAnchor(d);
    setView("day");
  }, []);

  // Keyboard: M/S/D/L switch views, T goes to today, ←/→ move the period.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable], dialog[open]") || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const v = VIEWS.find((x) => x.key.toLowerCase() === k);
      if (v) return setView(v.id);
      if (k === "t") return setAnchor(today);
      if (e.key === "Escape" && selectedId) return navigate({ module: "calendar" });
      if (t.closest("[data-item-id], [data-card-id]")) return;
      if (e.key === "ArrowLeft") setAnchor((a) => step(view, a, -1));
      if (e.key === "ArrowRight") setAnchor((a) => step(view, a, 1));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, today, selectedId]);

  const showRail = railOpen && view !== "list" && (!selectedId || wide);
  const nowMinutes = parseLocalDate(today).getTime() <= now ? Math.floor((now - parseLocalDate(today).getTime()) / 60_000) : 0;
  const anchorMonth = parseLocalDate(anchor).getMonth();
  const viewProps = {
    days: range.days,
    items,
    today,
    selectedId,
    draggingId: drag?.item.id ?? null,
    target: drag?.target ?? null,
    onOpen: open,
    onDragStart: start,
    best,
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Content Calendar">
        <PlatformFilter value={platform} onChange={setPlatform} />
        <Button variant="primary" icon={<Plus size={14} />} shortcut="C" onClick={() => openDialog("new-content", view === "list" ? {} : { date: anchor })}>
          Novo conteúdo
        </Button>
      </PageHeader>

      {phone ? (
        <div className="shrink-0 space-y-2 border-b border-line px-3 py-2">
          {view !== "list" ? (
            <div className="flex items-center gap-1">
              <IconButton label="Período anterior" onClick={() => setAnchor(step(view, anchor, -1))} className="size-9">
                <ChevronLeft size={18} />
              </IconButton>
              <h2 className="condensed min-w-0 flex-1 truncate text-center text-[17px] font-semibold tracking-[-0.01em] first-letter:uppercase">
                {periodLabel(view, anchor, weekStartsOn)}
              </h2>
              <IconButton label="Próximo período" onClick={() => setAnchor(step(view, anchor, 1))} className="size-9">
                <ChevronRight size={18} />
              </IconButton>
              <Button size="sm" onClick={() => setAnchor(today)} disabled={anchor === today}>
                Hoje
              </Button>
            </div>
          ) : (
            <div className="flex">
          <div role="radiogroup" aria-label="Período" className="flex rounded-ctl border border-line p-0.5">
            {(["upcoming", "past"] as const).map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={direction === d}
                onClick={() => setDirection(d)}
                className={cn(
                  "h-[24px] rounded-[4px] px-2.5 text-xs transition-colors max-md:h-[30px] max-md:text-[13px]",
                  direction === d ? "bg-active text-ink" : "text-ink-faint hover:text-ink-muted",
                )}
              >
                {d === "upcoming" ? "Próximos" : "Anteriores"}
              </button>
            ))}
          </div>
            </div>
          )}
          <div className="flex items-center gap-2">
          <div role="radiogroup" aria-label="Visualização" className="flex rounded-ctl border border-line p-0.5 max-md:flex-1">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                role="radio"
                aria-checked={view === v.id}
                title={`${v.label} (${v.key})`}
                onClick={() => setView(v.id)}
                className={cn(
                  "h-[24px] rounded-[4px] px-2.5 text-xs transition-colors max-md:h-[30px] max-md:flex-1 max-md:text-[13px]",
                  view === v.id ? "bg-active text-ink" : "text-ink-faint hover:text-ink-muted",
                )}
              >
                {v.label}
              </button>
            ))}
          </div>
          {view !== "list" && (
            <button
              type="button"
              aria-pressed={showRail}
              onClick={() => setRailOpen(!railOpen)}
              className={cn(
                "flex h-[28px] shrink-0 items-center gap-1.5 rounded-ctl px-2 text-xs transition-colors max-md:h-[34px] max-md:border max-md:border-line",
                showRail ? "text-ink" : "text-ink-faint hover:text-ink-muted",
              )}
            >
              <Inbox size={13} /> Sem data
              <span className="text-ink-faint tabular">{loose.length}</span>
            </button>
          )}
          </div>
        </div>
      ) : (
      <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-2 border-b border-line px-4 max-md:py-2">
        {view !== "list" ? (
          <>
            <Button size="sm" onClick={() => setAnchor(today)} title="Ir para hoje (T)">
              Hoje
            </Button>
            <IconButton label="Período anterior" onClick={() => setAnchor(step(view, anchor, -1))}>
              <ChevronLeft size={16} />
            </IconButton>
            <IconButton label="Próximo período" onClick={() => setAnchor(step(view, anchor, 1))}>
              <ChevronRight size={16} />
            </IconButton>
            <h2 className="condensed ml-1 text-[19px] font-semibold tracking-[-0.01em] whitespace-nowrap max-md:text-[17px]">{periodLabel(view, anchor, weekStartsOn)}</h2>
          </>
        ) : (
          <div role="radiogroup" aria-label="Período" className="flex rounded-ctl border border-line p-0.5">
            {(["upcoming", "past"] as const).map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={direction === d}
                onClick={() => setDirection(d)}
                className={cn(
                  "h-[24px] rounded-[4px] px-2.5 text-xs transition-colors",
                  direction === d ? "bg-active text-ink" : "text-ink-faint hover:text-ink-muted",
                )}
              >
                {d === "upcoming" ? "Próximos" : "Anteriores"}
              </button>
            ))}
          </div>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {view !== "list" && (
            <button
              type="button"
              aria-pressed={showRail}
              onClick={() => setRailOpen(!railOpen)}
              className={cn(
                "flex h-[28px] items-center gap-1.5 rounded-ctl px-2 text-xs transition-colors",
                showRail ? "text-ink" : "text-ink-faint hover:text-ink-muted",
              )}
            >
              <Inbox size={13} /> Sem data
              <span className="text-ink-faint tabular">{loose.length}</span>
            </button>
          )}
          <div role="radiogroup" aria-label="Visualização" className="flex rounded-ctl border border-line p-0.5">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                role="radio"
                aria-checked={view === v.id}
                title={`${v.label} (${v.key})`}
                onClick={() => setView(v.id)}
                className={cn(
                  "h-[24px] rounded-[4px] px-2.5 text-xs transition-colors",
                  view === v.id ? "bg-active text-ink" : "text-ink-faint hover:text-ink-muted",
                )}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      )}

      {view !== "list" && <BestTimesBar value={bestPlatform} onChange={setBestPlatform} best={best} />}

      <div className="relative flex min-h-0 flex-1">
        {showRail && (
          <aside
            data-drop-unscheduled
            aria-label="Conteúdos sem data"
            className={cn(
              "flex w-[248px] shrink-0 flex-col border-r border-line transition-colors max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-10 max-md:bg-canvas max-md:shadow-float",
              drag?.target?.kind === "unscheduled" && "bg-tally-soft",
            )}
          >
            <p className="px-4 pt-3 pb-2 text-xs leading-relaxed text-ink-faint">
              Arraste para o calendário para definir a data. Solte aqui para remover a data.
            </p>
            <ul data-autoscroll className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
              {loose.map((it) => (
                <li key={it.id}>
                  <button
                    type="button"
                    data-item-id={it.id}
                    onClick={() => open(it.id)}
                    onPointerDown={(e) => start(e, it)}
                    className={cn(
                      "flex h-8 w-full touch-none items-center gap-2 rounded-ctl px-2 text-left text-[13px] transition-colors",
                      it.id === selectedId ? "bg-active" : "hover:bg-hover",
                      drag?.item.id === it.id && "opacity-35",
                    )}
                  >
                    <ContentStatusGlyph status={it.status} size={13} />
                    <span className="min-w-0 flex-1 truncate">{it.title}</span>
                    {it.priority !== "none" && <PriorityGlyph priority={it.priority} size={12} />}
                  </button>
                </li>
              ))}
              {loose.length === 0 && <li className="px-2 py-2 text-xs text-ink-faint">Tudo o que está em aberto já tem data.</li>}
            </ul>
          </aside>
        )}

        <section aria-label="Calendário" className="flex min-w-0 flex-1 flex-col">
          {view === "month" &&
            (phone ? (
              <PhoneMonth
                days={range.days}
                items={items}
                today={today}
                anchor={anchor}
                anchorMonth={anchorMonth}
                weekStartsOn={weekStartsOn}
                selectedId={selectedId}
                onOpen={open}
                onPick={setAnchor}
                best={best}
              />
            ) : (
              <MonthView {...viewProps} anchorMonth={anchorMonth} weekStartsOn={weekStartsOn} onShowDay={showDay} />
            ))}
          {view === "week" && phone && (
            <PhoneWeek days={range.days} items={items} today={today} selectedId={selectedId} onOpen={open} onShowDay={showDay} best={best} />
          )}
          {(view === "day" || (view === "week" && !phone)) && <TimeGridView {...viewProps} nowMinutes={nowMinutes} />}
          {view === "list" && (
            <AgendaView items={agenda.data ?? []} today={today} selectedId={selectedId} direction={direction} onOpen={open} />
          )}
          {view !== "list" && (!phone || view === "day") && (
            <p className="flex h-8 shrink-0 items-center gap-1.5 border-t border-line px-4 text-[11.5px] text-ink-faint">
              <span className="contents max-md:hidden">
                Clique duas vezes em um dia para criar · arraste para mudar a data ·
                <Kbd>←</Kbd>
                <Kbd>→</Kbd> navegam ·
              </span>
              <span className="md:hidden">Horários em</span>
              <span className="max-md:hidden">horários em</span> {session.tz().replace(/_/g, " ")}
            </p>
          )}
        </section>

        {selectedId && <ContentInspector id={selectedId} origin="calendar" onClose={() => navigate({ module: "calendar" })} />}
      </div>

      {drag && (
        <div
          aria-hidden
          style={{ left: drag.x - Math.min(drag.offsetX, 200), top: drag.y - Math.min(drag.offsetY, 12), width: Math.min(drag.width, 240) }}
          className="pointer-events-none fixed z-50 flex h-[26px] items-center gap-1.5 rounded-[6px] border border-tally/50 bg-raised px-2 text-[12px] shadow-float"
        >
          <ContentStatusGlyph status={drag.item.status} size={12} />
          <span className="truncate">{drag.item.title}</span>
          {drag.target?.kind === "slot" && typeof drag.target.minutes === "number" && (
            <span className="ml-auto shrink-0 text-tally tabular">{minutesLabel(drag.target.minutes)}</span>
          )}
        </div>
      )}
    </div>
  );
}
