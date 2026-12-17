import { memo } from "react";
import { CalendarDays, ListChecks, Upload } from "lucide-react";
import { PlatformMark, PriorityGlyph } from "@/components/ui/Glyph";
import { cn } from "@/lib/cn";
import { fmt, parseLocalDate } from "@/lib/time";
import { minutesLabel } from "@/lib/zoned";
import { isOverdue, type ContentItem } from "@/services/repos/content";

export function scheduleLabel(item: ContentItem): string | null {
  if (!item.schedule) return null;
  const d = fmt.dateShort(parseLocalDate(item.schedule.date));
  return item.schedule.minutes == null ? d : `${d}, ${minutesLabel(item.schedule.minutes)}`;
}

/** Metadata line shared by board cards and calendar list rows. */
export function ContentMeta({ item, today, className }: { item: ContentItem; today: string; className?: string }) {
  const overdue = isOverdue(item, today);
  const when = item.publishedAt != null ? fmt.dateShort(item.publishedAt) : scheduleLabel(item);
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-ink-faint", className)}>
      {item.priority !== "none" && <PriorityGlyph priority={item.priority} size={13} />}
      {item.platforms.length > 0 && (
        <span className="flex items-center gap-1">
          {item.platforms.map((p) => (
            <PlatformMark key={p.platform} platform={p.platform} />
          ))}
        </span>
      )}
      {when && (
        <span className="flex items-center gap-1 tabular" title={item.publishedAt != null ? "Publicado em" : "Data planejada"}>
          {item.publishedAt != null ? <Upload size={11} /> : <CalendarDays size={11} />}
          {when}
        </span>
      )}
      {item.due && item.stage !== "published" && (
        <span className={cn("tabular", overdue && "text-danger")} title="Prazo">
          {overdue ? "Atrasado · " : "Prazo "}
          {fmt.dateShort(parseLocalDate(item.due))}
        </span>
      )}
      {item.tasksTotal > 0 && (
        <span className={cn("flex items-center gap-1 tabular", item.tasksDone === item.tasksTotal && "text-ink-muted")} title="Subtarefas">
          <ListChecks size={11} />
          {item.tasksDone}/{item.tasksTotal}
        </span>
      )}
      {item.seriesName && <span className="truncate">{item.seriesName}</span>}
    </div>
  );
}

interface CardProps {
  item: ContentItem;
  today: string;
  selected: boolean;
  dragging: boolean;
  onOpen: (id: string) => void;
  onPointerDown: (e: React.PointerEvent<HTMLElement>, item: ContentItem) => void;
  onKeyMove: (item: ContentItem, key: "left" | "right" | "up" | "down") => void;
}

export const ContentCard = memo(function ContentCard({ item, today, selected, dragging, onOpen, onPointerDown, onKeyMove }: CardProps) {
  const cancelled = item.status === "cancelled";
  return (
    <button
      type="button"
      data-card-id={item.id}
      onClick={() => onOpen(item.id)}
      onPointerDown={(e) => onPointerDown(e, item)}
      onKeyDown={(e) => {
        if (!e.altKey) return;
        const key = ({ ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" } as const)[
          e.key as "ArrowLeft"
        ];
        if (key) {
          e.preventDefault();
          onKeyMove(item, key);
        }
      }}
      aria-current={selected ? "true" : undefined}
      aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown"
      className={cn(
        "block w-full touch-none rounded-[8px] border bg-raised px-3 py-2.5 text-left transition-[border-color,opacity,box-shadow] duration-100",
        selected ? "border-tally/60 ring-1 ring-tally/25" : "border-line hover:border-line-strong",
        dragging && "opacity-35",
        cancelled && "opacity-60",
      )}
    >
      <span
        className={cn(
          "line-clamp-3 text-[13px] leading-snug text-ink",
          cancelled && "text-ink-muted line-through decoration-ink-faint",
        )}
      >
        {item.title}
      </span>
      <ContentMeta item={item} today={today} className="mt-2" />
    </button>
  );
});

/** Floating copy of the card under the pointer while dragging. */
export function DragGhost({ item, x, y, offsetX, offsetY, width, today }: {
  item: ContentItem;
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  width: number;
  today: string;
}) {
  return (
    <div
      aria-hidden
      style={{ left: x - offsetX, top: y - offsetY, width }}
      className="pointer-events-none fixed z-50 rotate-[1.5deg] rounded-[8px] border border-tally/50 bg-raised px-3 py-2.5 shadow-float"
    >
      <span className="line-clamp-3 text-[13px] leading-snug text-ink">{item.title}</span>
      <ContentMeta item={item} today={today} className="mt-2" />
    </div>
  );
}
