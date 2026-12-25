// The calendar on a phone (0.16). Seven columns of 55 px cannot hold titles, so
// the month shows dots and the day you tap is listed under it with full titles;
// the week is a list of its days. Tapping an item opens it, where the date can
// be changed (no dragging on a touch screen that also scrolls).

import { useMemo } from "react";
import { Plus } from "lucide-react";
import { openDialog } from "@/app/actions";
import { ContentStatusGlyph, PlatformMark } from "@/components/ui/Glyph";
import { cn } from "@/lib/cn";
import { parseLocalDate } from "@/lib/time";
import { minutesLabel } from "@/lib/zoned";
import { windowLabel } from "@/services/bestTimes";
import { CONTENT_STATUS_LABEL, calendarDate, calendarMinutes, type ContentItem } from "@/services/repos/content";
import { windowsOn, type BestTimes } from "./BestTimes";
import { weekdayLabels } from "./dates";

const longDay = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });

function useByDay(items: ContentItem[]) {
  return useMemo(() => {
    const m = new Map<string, ContentItem[]>();
    for (const i of items) {
      const d = calendarDate(i)!;
      m.set(d, [...(m.get(d) ?? []), i]);
    }
    for (const list of m.values()) list.sort((a, b) => (calendarMinutes(a) ?? -1) - (calendarMinutes(b) ?? -1));
    return m;
  }, [items]);
}

/** One item, whole title, one tap to open. */
function Row({ item, selected, onOpen }: { item: ContentItem; selected: boolean; onOpen: (id: string) => void }) {
  const m = calendarMinutes(item);
  return (
    <li>
      <button
        type="button"
        data-item-id={item.id}
        onClick={() => onOpen(item.id)}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "grid min-h-11 w-full grid-cols-[52px_16px_minmax(0,1fr)] items-center gap-2.5 rounded-ctl px-2 py-1.5 text-left transition-colors",
          selected ? "bg-active" : "active:bg-hover",
        )}
      >
        <span className="text-xs whitespace-nowrap text-ink-faint tabular">{m != null ? minutesLabel(m) : "dia todo"}</span>
        <ContentStatusGlyph status={item.status} />
        <span className="min-w-0">
          <span className={cn("block text-sm leading-snug", item.status === "cancelled" ? "text-ink-faint line-through" : "text-ink")}>
            {item.title}
          </span>
          <span className="mt-0.5 flex items-center gap-2 text-[11.5px] text-ink-muted">
            {CONTENT_STATUS_LABEL[item.status]}
            {item.platforms.map((p) => (
              <PlatformMark key={p.platform} platform={p.platform} size={11} />
            ))}
          </span>
        </span>
      </button>
    </li>
  );
}

function BestLine({ best, date }: { best?: BestTimes | null; date: string }) {
  const { study, own } = windowsOn(best, date);
  const first = own[0]?.window ?? study[0];
  if (!first) return null;
  return <span className="text-[11.5px] text-tally/90">melhor horário {windowLabel(first)}</span>;
}

/** The items of one day, under the month grid or in the week list. */
function DayList({
  date,
  items,
  today,
  selectedId,
  onOpen,
  best,
  onShowDay,
}: {
  date: string;
  items: ContentItem[];
  today: string;
  selectedId: string | null;
  onOpen: (id: string) => void;
  best?: BestTimes | null;
  onShowDay?: (date: string) => void;
}) {
  const label = longDay.format(parseLocalDate(date));
  return (
    <section className="border-b border-line px-3 py-2.5 last:border-0">
      <div className="flex items-center gap-2 px-2">
        <h3 className="min-w-0 flex-1">
          {onShowDay ? (
            <button type="button" onClick={() => onShowDay(date)} className="text-left text-sm font-medium first-letter:uppercase">
              {date === today ? <span className="text-tally">Hoje · </span> : null}
              {label}
            </button>
          ) : (
            <span className="text-sm font-medium first-letter:uppercase">
              {date === today ? <span className="text-tally">Hoje · </span> : null}
              {label}
            </span>
          )}
          <span className="block">
            <BestLine best={best} date={date} />
          </span>
        </h3>
        <button
          type="button"
          aria-label={`Novo conteúdo em ${label}`}
          onClick={() => openDialog("new-content", { date })}
          className="flex size-9 shrink-0 items-center justify-center rounded-ctl text-ink-muted active:bg-hover"
        >
          <Plus size={16} />
        </button>
      </div>
      {items.length > 0 ? (
        <ul className="mt-1">
          {items.map((it) => (
            <Row key={it.id} item={it} selected={it.id === selectedId} onOpen={onOpen} />
          ))}
        </ul>
      ) : (
        <p className="px-2 pt-1 text-xs text-ink-faint">Nada marcado neste dia.</p>
      )}
    </section>
  );
}

export function PhoneMonth({
  days,
  items,
  today,
  anchor,
  anchorMonth,
  weekStartsOn,
  selectedId,
  onOpen,
  onPick,
  best,
}: {
  days: string[];
  items: ContentItem[];
  today: string;
  anchor: string;
  anchorMonth: number;
  weekStartsOn: 0 | 1;
  selectedId: string | null;
  onOpen: (id: string) => void;
  onPick: (date: string) => void;
  best?: BestTimes | null;
}) {
  const byDay = useByDay(items);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="grid grid-cols-7 px-1 pt-1.5">
        {weekdayLabels(weekStartsOn).map((w) => (
          <div key={w} className="pb-1 text-center text-[11px] text-ink-faint first-letter:uppercase">
            {w.slice(0, 3)}
          </div>
        ))}
        {days.map((d) => {
          const list = byDay.get(d) ?? [];
          const date = parseLocalDate(d);
          const outside = date.getMonth() !== anchorMonth;
          const picked = d === anchor;
          return (
            <button
              key={d}
              type="button"
              data-drop-date={d}
              onClick={() => onPick(d)}
              aria-pressed={picked}
              aria-label={`${longDay.format(date)}${list.length ? `, ${list.length} ${list.length === 1 ? "conteúdo" : "conteúdos"}` : ""}`}
              className={cn(
                "flex h-[50px] flex-col items-center justify-start gap-1 rounded-ctl pt-1.5 transition-colors",
                picked && "bg-active",
              )}
            >
              <span
                className={cn(
                  "flex size-[26px] items-center justify-center rounded-full text-[13px] tabular",
                  d === today ? "bg-tally font-semibold text-tally-ink" : outside ? "text-ink-faint/60" : picked ? "text-ink" : "text-ink-muted",
                )}
              >
                {date.getDate()}
              </span>
              <span className="flex h-[6px] items-center gap-[3px]" aria-hidden>
                {list.slice(0, 3).map((it) => (
                  <span
                    key={it.id}
                    className={cn("size-[5px] rounded-full", it.stage === "published" ? "bg-ok" : it.status === "cancelled" ? "bg-ink-faint" : "bg-tally")}
                  />
                ))}
                {list.length > 3 && <span className="text-[9px] leading-none text-ink-faint">+</span>}
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 border-t border-line">
        <DayList date={anchor} items={byDay.get(anchor) ?? []} today={today} selectedId={selectedId} onOpen={onOpen} best={best} />
      </div>
    </div>
  );
}

export function PhoneWeek({
  days,
  items,
  today,
  selectedId,
  onOpen,
  onShowDay,
  best,
}: {
  days: string[];
  items: ContentItem[];
  today: string;
  selectedId: string | null;
  onOpen: (id: string) => void;
  onShowDay: (date: string) => void;
  best?: BestTimes | null;
}) {
  const byDay = useByDay(items);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {days.map((d) => (
        <DayList
          key={d}
          date={d}
          items={byDay.get(d) ?? []}
          today={today}
          selectedId={selectedId}
          onOpen={onOpen}
          best={best}
          onShowDay={onShowDay}
        />
      ))}
    </div>
  );
}
