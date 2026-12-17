import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import { addDays, fmt, localDate, parseLocalDate } from "@/lib/time";
import { ACTIVITY_LABEL, CONTRIBUTION_TYPES, type FeedType } from "@/services/repos/activities";
import type { HeatDay, Heatmap } from "./heatmap";

const LEVEL_BG = ["bg-exp-0", "bg-exp-1", "bg-exp-2", "bg-exp-3", "bg-exp-4"] as const;
const GAP = 3;
const LABEL_W = 28;

/** Cell size that lets the year fill the available width (10–16px). */
function useCellSize(ref: React.RefObject<HTMLDivElement | null>, columns: number) {
  const [cell, setCell] = useState(12);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const w = entry!.contentRect.width - LABEL_W;
      setCell(Math.max(10, Math.min(16, Math.floor(w / columns) - GAP)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, columns]);
  return cell;
}
const WEEKDAY = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

interface Props {
  heatmap: Heatmap;
  weekStartsOn: 0 | 1;
  selected: string | null;
  onSelect: (date: string | null) => void;
}

function describe(day: HeatDay): string {
  const when = fmt.longDay(parseLocalDate(day.date));
  if (day.total === 0) return `Sem atividade em ${when}`;
  return `${fmt.count(day.total, "contribuição", "contribuições")} em ${when}`;
}

export function HeatmapView({ heatmap, weekStartsOn, selected, onSelect }: Props) {
  const gridRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const CELL = useCellSize(hostRef, heatmap.weeks.length);
  const [hover, setHover] = useState<{ day: HeatDay; x: number; y: number } | null>(null);
  const today = localDate();
  const focusDate = selected ?? today;

  const byDate = useMemo(() => {
    const m = new Map<string, HeatDay>();
    heatmap.weeks.flat().forEach((d) => m.set(d.date, d));
    return m;
  }, [heatmap]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement;
    const date = target.dataset.date;
    if (!date) return;
    const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (e.key === "Escape") onSelect(null);
    if (!step) return;
    e.preventDefault();
    const next = localDate(addDays(parseLocalDate(date), step));
    const day = byDate.get(next);
    if (!day?.inRange) return;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${next}"]`)?.focus();
  }

  const rowLabels = WEEKDAY.map((_, i) => WEEKDAY[(i + weekStartsOn) % 7]!);

  return (
    <div ref={hostRef} className="relative select-none">
      <div className="flex" style={{ paddingLeft: LABEL_W }}>
        <div className="relative h-4 text-[11px] text-ink-faint" style={{ width: heatmap.weeks.length * (CELL + GAP) }}>
          {heatmap.monthLabels.map((m) => (
            <span key={`${m.col}-${m.label}`} className="absolute top-0" style={{ left: m.col * (CELL + GAP) }}>
              {m.label}
            </span>
          ))}
        </div>
      </div>
      <div className="flex">
        <div className="flex flex-col text-[10.5px] text-ink-faint" style={{ gap: GAP, width: LABEL_W }}>
          {rowLabels.map((l, i) => (
            <span key={l} className="flex items-center leading-none" style={{ height: CELL, visibility: i % 2 === 1 ? "visible" : "hidden" }}>
              {l}
            </span>
          ))}
        </div>
        <div
          ref={gridRef}
          role="grid"
          aria-label="Contribuições dos últimos 365 dias"
          onKeyDown={onKeyDown}
          className="flex"
          style={{ gap: GAP }}
          onMouseLeave={() => setHover(null)}
        >
          {heatmap.weeks.map((week, col) => (
            <div key={col} role="row" className="flex flex-col" style={{ gap: GAP }}>
              {week.map((day) =>
                day.inRange ? (
                  <button
                    key={day.date}
                    type="button"
                    role="gridcell"
                    data-date={day.date}
                    tabIndex={day.date === focusDate ? 0 : -1}
                    aria-label={describe(day)}
                    aria-selected={selected === day.date}
                    onClick={() => onSelect(selected === day.date ? null : day.date)}
                    onMouseEnter={(e) => {
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      const host = gridRef.current!.getBoundingClientRect();
                      setHover({ day, x: r.left - host.left + CELL / 2 + LABEL_W, y: r.top - host.top + 16 });
                    }}
                    className={cn(
                      "rounded-[3px] transition-[box-shadow,transform] duration-100 focus-visible:outline-none",
                      LEVEL_BG[day.level],
                      day.level === 4 && "shadow-[0_0_6px_rgb(245_184_61/0.45)]",
                      selected === day.date && "ring-2 ring-ink ring-offset-1 ring-offset-canvas",
                      "focus-visible:ring-2 focus-visible:ring-tally focus-visible:ring-offset-1 focus-visible:ring-offset-canvas",
                      day.date === today && selected !== day.date && "ring-1 ring-ink-faint",
                    )}
                    style={{ width: CELL, height: CELL }}
                  />
                ) : (
                  <span key={day.date} aria-hidden style={{ width: CELL, height: CELL }} />
                ),
              )}
            </div>
          ))}
        </div>
      </div>
      {hover && (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-full rounded-ctl border border-line-strong bg-raised px-2.5 py-1.5 text-xs whitespace-nowrap shadow-float"
          style={{ left: hover.x, top: hover.y - 6 }}
        >
          <div className="text-ink">{describe(hover.day)}</div>
          {hover.day.total > 0 && (
            <div className="mt-1 space-y-0.5 text-ink-muted">
              {([...CONTRIBUTION_TYPES, "manual", "work_session"] as FeedType[])
                .filter((t) => hover.day.byType[t])
                .map((t) => (
                  <div key={t} className="flex justify-between gap-4 tabular">
                    <span>{ACTIVITY_LABEL[t]}</span>
                    <span>{hover.day.byType[t]}</span>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function HeatLegend() {
  const CELL = 11;
  return (
    <div className="flex items-center gap-1.5 text-[11px] text-ink-faint" aria-hidden>
      <span>Menos</span>
      {LEVEL_BG.map((bg) => (
        <span key={bg} className={cn("rounded-[3px]", bg)} style={{ width: CELL, height: CELL }} />
      ))}
      <span>Mais</span>
    </div>
  );
}
