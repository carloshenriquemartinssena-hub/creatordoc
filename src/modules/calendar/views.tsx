import { memo, useLayoutEffect, useMemo, useRef } from "react";
import { windowsOn, type BestTimes } from "./BestTimes";
import { windowLabel } from "@/services/bestTimes";
import { Plus } from "lucide-react";
import { openDialog } from "@/app/actions";
import { IconButton } from "@/components/ui/Button";
import { ContentStatusGlyph, PlatformMark } from "@/components/ui/Glyph";
import { cn } from "@/lib/cn";
import { fmt, parseLocalDate } from "@/lib/time";
import { minutesLabel } from "@/lib/zoned";
import {
  CONTENT_STATUS_LABEL,
  STAGE_LABEL,
  calendarDate,
  calendarMinutes,
  type ContentItem,
} from "@/services/repos/content";
import { ContentMeta } from "../content/ContentCard";
import { weekdayLabels } from "./dates";

export interface DropTarget {
  kind: "date" | "slot" | "unscheduled";
  date?: string;
  /** "keep" = same time of day as before (month cells). */
  minutes?: number | null | "keep";
}

export interface ViewProps {
  days: string[];
  items: ContentItem[];
  today: string;
  selectedId: string | null;
  draggingId: string | null;
  target: DropTarget | null;
  onOpen: (id: string) => void;
  onDragStart: (e: React.PointerEvent<HTMLElement>, item: ContentItem) => void;
  /** Best times to post of the chosen platform, drawn behind the content. */
  best?: BestTimes | null;
}

const draggable = (item: ContentItem) => item.stage !== "published";

/** One line in a month cell or the all-day row. */
export const Chip = memo(function Chip({
  item,
  selected,
  dragging,
  onOpen,
  onDragStart,
  showTime = true,
}: {
  item: ContentItem;
  selected: boolean;
  dragging: boolean;
  onOpen: (id: string) => void;
  onDragStart: ViewProps["onDragStart"];
  showTime?: boolean;
}) {
  const minutes = calendarMinutes(item);
  const cancelled = item.status === "cancelled";
  return (
    <button
      type="button"
      data-item-id={item.id}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(item.id);
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={draggable(item) ? (e) => onDragStart(e, item) : undefined}
      title={`${item.title} · ${CONTENT_STATUS_LABEL[item.status]}`}
      className={cn(
        "flex h-[22px] w-full min-w-0 touch-none items-center gap-1.5 rounded-[5px] px-1.5 text-left text-[12px] transition-colors",
        selected ? "bg-tally-soft text-ink ring-1 ring-tally/40" : "hover:bg-active",
        dragging && "opacity-35",
      )}
    >
      <ContentStatusGlyph status={item.status} size={12} />
      {showTime && minutes != null && <span className="shrink-0 text-ink-faint tabular">{minutesLabel(minutes)}</span>}
      <span className={cn("min-w-0 flex-1 truncate", cancelled ? "text-ink-faint line-through" : "text-ink")}>{item.title}</span>
      {item.platforms.slice(0, 3).map((p) => (
        <span key={p.platform} className="hidden shrink-0 @min-[150px]:inline">
          <PlatformMark platform={p.platform} size={10} />
        </span>
      ))}
    </button>
  );
});

// ─── Month ──────────────────────────────────────────────────────────────────

const MAX_CHIPS = 4;

export function MonthView({
  days,
  items,
  today,
  anchorMonth,
  weekStartsOn,
  selectedId,
  draggingId,
  target,
  onOpen,
  onDragStart,
  onShowDay,
  best,
}: ViewProps & { anchorMonth: number; weekStartsOn: 0 | 1; onShowDay: (date: string) => void }) {
  const byDay = useMemo(() => {
    const m = new Map<string, ContentItem[]>();
    for (const i of items) {
      const d = calendarDate(i)!;
      m.set(d, [...(m.get(d) ?? []), i]);
    }
    return m;
  }, [items]);
  const weeks = days.length / 7;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid shrink-0 grid-cols-7 border-b border-line">
        {weekdayLabels(weekStartsOn).map((w) => (
          <div key={w} className="px-2.5 py-1.5 text-xs text-ink-faint first-letter:uppercase">
            {w}
          </div>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-7" style={{ gridTemplateRows: `repeat(${weeks}, minmax(0, 1fr))` }}>
        {days.map((d, i) => {
          const list = byDay.get(d) ?? [];
          const date = parseLocalDate(d);
          const outside = date.getMonth() !== anchorMonth;
          const isTarget = target?.kind === "date" && target.date === d;
          const shown = list.length > MAX_CHIPS ? list.slice(0, MAX_CHIPS - 1) : list;
          return (
            <div
              key={d}
              data-drop-date={d}
              onDoubleClick={() => openDialog("new-content", { date: d })}
              className={cn(
                "group @container relative flex min-h-0 flex-col gap-px overflow-hidden border-line px-1 pt-1 pb-1",
                i % 7 !== 6 && "border-r",
                i < days.length - 7 && "border-b",
                outside && "bg-dim",
                isTarget && "bg-tally-soft",
              )}
            >
              <div className="flex h-[22px] shrink-0 items-center justify-between px-1">
                <span
                  className={cn(
                    "flex h-[20px] min-w-[20px] shrink-0 items-center justify-center rounded-full px-1 text-xs whitespace-nowrap tabular",
                    d === today ? "bg-tally font-semibold text-tally-ink" : outside ? "text-ink-faint/70" : "text-ink-muted",
                  )}
                >
                  {date.getDate() === 1 ? (
                    <>
                      <span className="max-md:hidden">{fmt.dateShort(date).replace(".", "")}</span>
                      <span className="md:hidden">1</span>
                    </>
                  ) : (
                    date.getDate()
                  )}
                </span>
                <BestLabel best={best} date={d} />
                <IconButton
                  label={`Novo conteúdo em ${fmt.date(date)}`}
                  onClick={() => openDialog("new-content", { date: d })}
                  className="size-[20px] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-md:hidden"
                >
                  <Plus size={12} />
                </IconButton>
              </div>
              {shown.map((it) => (
                <Chip
                  key={it.id}
                  item={it}
                  selected={it.id === selectedId}
                  dragging={it.id === draggingId}
                  onOpen={onOpen}
                  onDragStart={onDragStart}
                />
              ))}
              {list.length > shown.length && (
                <button
                  type="button"
                  onClick={() => onShowDay(d)}
                  className="h-[20px] shrink-0 rounded-[5px] px-1.5 text-left text-[11.5px] text-ink-faint hover:bg-active hover:text-ink"
                >
                  +{list.length - shown.length} mais
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The first best window of the day, in the month cell's header (wide cells only). */
function BestLabel({ best, date }: { best?: BestTimes | null; date: string }) {
  const { study, own } = windowsOn(best, date);
  if (!study.length && !own.length) return null;
  const first = study[0] ?? own[0]!.window;
  return (
    <span
      className="mr-auto ml-1.5 hidden truncate text-[10.5px] text-tally tabular @min-[110px]:inline"
      title={[...study.map((w) => `Melhor horário: ${windowLabel(w)}`), ...own.map((o) => `Seu melhor horário: ${windowLabel(o.window)}`)].join("\n")}
    >
      {own.length ? "★ " : ""}
      {windowLabel(first)}
    </span>
  );
}

/** Shaded hours behind a day column: the study's windows, and the person's own best blocks outlined. */
function BestBands({ best, date }: { best?: BestTimes | null; date: string }) {
  const { study, own } = windowsOn(best, date);
  return (
    <>
      {study.map(([from, to]) => (
        <div
          key={`s${from}`}
          aria-hidden
          className="pointer-events-none absolute inset-x-0 z-0 bg-tally-soft"
          style={{ top: (from / 60) * HOUR_PX, height: ((to - from) / 60) * HOUR_PX }}
        >
          <span className="absolute top-0.5 right-1 text-[10px] text-tally/80">melhor horário</span>
        </div>
      ))}
      {own.map((o) => (
        <div
          key={`o${o.window[0]}`}
          aria-hidden
          className="pointer-events-none absolute inset-x-0.5 z-0 rounded-[4px] border border-dashed border-tally/70"
          style={{ top: (o.window[0] / 60) * HOUR_PX, height: ((o.window[1] - o.window[0]) / 60) * HOUR_PX }}
        >
          <span className="absolute bottom-0.5 right-1 text-[10px] text-tally">★ seu melhor</span>
        </div>
      ))}
    </>
  );
}

// ─── Week / day (time grid) ─────────────────────────────────────────────────

export const HOUR_PX = 48;
const SLOT_MIN = 30;

/** Lanes for items that would overlap (each item occupies 30 minutes). */
function layout(items: ContentItem[]): Map<string, { lane: number; lanes: number }> {
  const timed = items
    .map((i) => ({ i, m: calendarMinutes(i)! }))
    .sort((a, b) => a.m - b.m);
  const out = new Map<string, { lane: number; lanes: number }>();
  let cluster: { id: string; lane: number }[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;
  const flush = () => {
    for (const c of cluster) out.set(c.id, { lane: c.lane, lanes: laneEnds.length });
    cluster = [];
    laneEnds = [];
  };
  for (const { i, m } of timed) {
    if (m >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= m);
    if (lane === -1) lane = laneEnds.push(0) - 1;
    laneEnds[lane] = m + SLOT_MIN;
    clusterEnd = Math.max(clusterEnd, m + SLOT_MIN);
    cluster.push({ id: i.id, lane });
  }
  flush();
  return out;
}

export function TimeGridView({
  days,
  items,
  today,
  nowMinutes,
  selectedId,
  draggingId,
  target,
  onOpen,
  onDragStart,
  best,
}: ViewProps & { nowMinutes: number }) {
  const scroller = useRef<HTMLDivElement>(null);
  const single = days.length === 1;
  const byDay = useMemo(() => {
    const m = new Map<string, { allDay: ContentItem[]; timed: ContentItem[] }>();
    for (const d of days) m.set(d, { allDay: [], timed: [] });
    for (const i of items) {
      const slot = m.get(calendarDate(i)!);
      if (!slot) continue;
      (calendarMinutes(i) == null ? slot.allDay : slot.timed).push(i);
    }
    return m;
  }, [items, days]);

  // Open at the working day, not at midnight.
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = HOUR_PX * 7.5;
  }, [single]);

  const cols = `56px repeat(${days.length}, minmax(0, 1fr))`;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid shrink-0 border-b border-line" style={{ gridTemplateColumns: cols }}>
        <div />
        {days.map((d) => {
          const date = parseLocalDate(d);
          return (
            <div key={d} className="flex items-baseline gap-1.5 border-l border-line px-2.5 py-2">
              <span className="text-xs text-ink-faint first-letter:uppercase">
                {new Intl.DateTimeFormat("pt-BR", { weekday: single ? "long" : "short" }).format(date).replace(".", "")}
              </span>
              <span
                className={cn(
                  "condensed flex h-[24px] min-w-[24px] items-center justify-center rounded-full px-1 text-[17px] font-semibold tabular",
                  d === today ? "bg-tally text-tally-ink" : "text-ink",
                )}
              >
                {date.getDate()}
              </span>
            </div>
          );
        })}
      </div>
      {/* All-day row: day-only plans and publications */}
      <div className="grid shrink-0 border-b border-line" style={{ gridTemplateColumns: cols }}>
        <div className="px-2 py-1.5 text-right text-[11px] leading-tight text-ink-faint">dia inteiro</div>
        {days.map((d) => (
          <div
            key={d}
            data-drop-date={d}
            data-all-day
            onDoubleClick={() => openDialog("new-content", { date: d })}
            className={cn(
              "@container flex min-h-[32px] flex-col gap-px border-l border-line p-1",
              target?.kind === "date" && target.date === d && "bg-tally-soft",
            )}
          >
            {byDay.get(d)!.allDay.map((it) => (
              <Chip key={it.id} item={it} selected={it.id === selectedId} dragging={it.id === draggingId} onOpen={onOpen} onDragStart={onDragStart} />
            ))}
          </div>
        ))}
      </div>
      <div ref={scroller} data-autoscroll className="min-h-0 flex-1 overflow-y-auto">
        <div className="relative grid" style={{ gridTemplateColumns: cols, height: HOUR_PX * 24 }}>
          <div className="relative">
            {Array.from({ length: 23 }, (_, h) => (
              <span key={h} className="absolute right-2 -translate-y-1/2 text-[11px] text-ink-faint tabular" style={{ top: (h + 1) * HOUR_PX }}>
                {String(h + 1).padStart(2, "0")}:00
              </span>
            ))}
          </div>
          {days.map((d) => (
            <DayColumn
              key={d}
              date={d}
              items={byDay.get(d)!.timed}
              isToday={d === today}
              nowMinutes={nowMinutes}
              wide={single}
              selectedId={selectedId}
              draggingId={draggingId}
              target={target?.kind === "slot" && target.date === d ? (target.minutes as number) : null}
              onOpen={onOpen}
              onDragStart={onDragStart}
              best={best}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function DayColumn({
  date,
  items,
  isToday,
  nowMinutes,
  wide,
  selectedId,
  draggingId,
  target,
  onOpen,
  onDragStart,
  best,
}: {
  best?: BestTimes | null;
  date: string;
  items: ContentItem[];
  isToday: boolean;
  nowMinutes: number;
  wide: boolean;
  selectedId: string | null;
  draggingId: string | null;
  target: number | null;
  onOpen: (id: string) => void;
  onDragStart: ViewProps["onDragStart"];
}) {
  const lanes = useMemo(() => layout(items), [items]);
  return (
    <div
      data-drop-slot={date}
      onDoubleClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const m = Math.max(0, Math.min(23 * 60 + 30, Math.floor(((e.clientY - r.top) / HOUR_PX) * 2) * 30));
        openDialog("new-content", { date, minutes: m });
      }}
      className="relative border-l border-line"
      style={{
        backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR_PX - 1}px, var(--color-line) ${HOUR_PX - 1}px, var(--color-line) ${HOUR_PX}px)`,
      }}
    >
      <BestBands best={best} date={date} />
      {target != null && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-1 z-10 rounded-[5px] border border-tally/60 bg-tally-soft px-1.5 text-[11px] leading-[22px] text-tally tabular"
          style={{ top: (target / 60) * HOUR_PX, height: HOUR_PX / 2 }}
        >
          {minutesLabel(target)}
        </div>
      )}
      {items.map((it) => {
        const m = calendarMinutes(it)!;
        const l = lanes.get(it.id) ?? { lane: 0, lanes: 1 };
        const cancelled = it.status === "cancelled";
        return (
          <button
            key={it.id}
            type="button"
            data-item-id={it.id}
            onClick={() => onOpen(it.id)}
            onDoubleClick={(e) => e.stopPropagation()}
            onPointerDown={draggable(it) ? (e) => onDragStart(e, it) : undefined}
            title={`${minutesLabel(m)} · ${it.title}`}
            className={cn(
              "absolute z-[1] flex touch-none flex-col overflow-hidden rounded-[5px] border px-1.5 py-[3px] text-left transition-colors",
              it.id === selectedId ? "border-tally/60 bg-tally-tint" : "border-line-strong bg-raised hover:bg-hover",
              it.id === draggingId && "opacity-35",
            )}
            style={{
              top: (m / 60) * HOUR_PX + 1,
              height: HOUR_PX / 2 - 2 + (wide ? HOUR_PX / 2 : 0),
              left: `calc(${(l.lane / l.lanes) * 100}% + 3px)`,
              width: `calc(${100 / l.lanes}% - 6px)`,
            }}
          >
            <span className="flex min-w-0 items-center gap-1.5 text-[12px] leading-[16px]">
              <ContentStatusGlyph status={it.status} size={11} />
              <span className="shrink-0 text-ink-faint tabular">{minutesLabel(m)}</span>
              <span className={cn("min-w-0 truncate", cancelled ? "text-ink-faint line-through" : "text-ink")}>{it.title}</span>
            </span>
            {wide && (
              <span className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-faint">
                {it.platforms.map((p) => (
                  <PlatformMark key={p.platform} platform={p.platform} size={10} />
                ))}
                <span>{STAGE_LABEL[it.stage]}</span>
              </span>
            )}
          </button>
        );
      })}
      {isToday && (
        // The tally light of the calendar: where "now" is.
        <div aria-label="Agora" className="pointer-events-none absolute inset-x-0 z-[2] h-0" style={{ top: (nowMinutes / 60) * HOUR_PX }}>
          <div className="absolute -top-[4px] -left-[4px] size-[8px] rounded-full bg-tally" />
          <div className="h-[2px] -translate-y-1/2 bg-tally" />
        </div>
      )}
    </div>
  );
}

// ─── List (agenda) ──────────────────────────────────────────────────────────

export function AgendaView({
  items,
  today,
  selectedId,
  direction,
  onOpen,
}: {
  items: ContentItem[];
  today: string;
  selectedId: string | null;
  direction: "upcoming" | "past";
  onOpen: (id: string) => void;
}) {
  const groups = useMemo(() => {
    const g: { date: string; items: ContentItem[] }[] = [];
    for (const i of items) {
      const d = calendarDate(i)!;
      const last = g.at(-1);
      if (last?.date === d) last.items.push(i);
      else g.push({ date: d, items: [i] });
    }
    return g;
  }, [items]);
  if (groups.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-sm text-ink-muted">
        {direction === "upcoming" ? "Nada planejado a partir de hoje." : "Nenhuma publicação ou plano anterior a hoje."}
      </div>
    );
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[880px] px-6 pt-4 pb-10">
        {groups.map((g) => {
          const date = parseLocalDate(g.date);
          return (
            <section key={g.date} className="grid grid-cols-[120px_minmax(0,1fr)] gap-4 border-b border-line py-3 max-md:grid-cols-[56px_minmax(0,1fr)] max-md:gap-2">
              <h3 className="pt-1.5">
                <span className={cn("condensed block text-[22px] leading-none font-semibold tabular", g.date === today && "text-tally")}>
                  {date.getDate()}
                </span>
                <span className="mt-1 block text-xs text-ink-faint first-letter:uppercase">
                  {g.date === today ? "Hoje" : new Intl.DateTimeFormat("pt-BR", { weekday: "long" }).format(date)}
                  <span className="block normal-case">{new Intl.DateTimeFormat("pt-BR", { month: "short", year: "numeric" }).format(date).replace(".", "")}</span>
                </span>
              </h3>
              <ul>
                {g.items.map((it) => {
                  const m = calendarMinutes(it);
                  return (
                    <li key={it.id}>
                      <button
                        type="button"
                        onClick={() => onOpen(it.id)}
                        aria-current={it.id === selectedId ? "true" : undefined}
                        className={cn(
                          "grid w-full grid-cols-[52px_16px_minmax(0,1fr)] items-start gap-2.5 rounded-ctl px-2 py-2 text-left transition-colors",
                          it.id === selectedId ? "bg-active" : "hover:bg-hover",
                        )}
                      >
                        <span className="pt-px text-xs text-ink-faint tabular">
                          {it.publishedAt != null ? "" : m != null ? minutesLabel(m) : "dia todo"}
                        </span>
                        <span className="pt-0.5">
                          <ContentStatusGlyph status={it.status} />
                        </span>
                        <span className="min-w-0">
                          <span className={cn("block truncate text-sm", it.status === "cancelled" ? "text-ink-faint line-through" : "text-ink")}>
                            {it.title}
                          </span>
                          <span className="mt-0.5 flex items-center gap-2.5">
                            <span className="text-[11.5px] text-ink-muted">{CONTENT_STATUS_LABEL[it.status]}</span>
                            <ContentMeta item={{ ...it, schedule: null, publishedAt: null }} today={today} />
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
