import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Plus } from "lucide-react";
import { qk } from "@/app/queries";
import { useSession } from "@/app/session-context";
import { ContentStatusGlyph, PlatformMark, PriorityGlyph, StageGlyph } from "@/components/ui/Glyph";
import { MenuItem, Popover } from "@/components/ui/Popover";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { fileNameOf } from "@/lib/files";
import { fmt, parseLocalDate } from "@/lib/time";
import {
  CONTENT_STATUS_LABEL,
  CONTENT_STATUSES,
  PLATFORM_FORMATS,
  PLATFORM_LABEL,
  PLATFORMS,
  PRIORITIES,
  PRIORITY_LABEL,
  STAGE_LABEL,
  STAGES,
  formatLabel,
  type ContentPlatform,
  type ContentStatus,
  type HistoryEntry,
  type Platform,
  type Priority,
  type Stage,
} from "@/services/repos/content";
import { createSeries, listSeries } from "@/services/repos/ideas";

export const propButton =
  "flex h-[28px] max-w-full items-center gap-2 whitespace-nowrap rounded-ctl px-2 -ml-2 text-sm text-ink hover:bg-hover transition-colors";

export function Prop({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[32px] items-center">
      <div className="w-[92px] shrink-0 text-xs text-ink-faint">{label}</div>
      <div className="flex min-w-0 flex-1 items-center gap-1">{children}</div>
    </div>
  );
}

export function StagePicker({ value, onChange, className }: { value: Stage; onChange: (s: Stage) => void; className?: string }) {
  return (
    <Popover
      width={230}
      trigger={({ toggle }) => (
        <button type="button" onClick={toggle} className={cn(propButton, className)}>
          <StageGlyph stage={value} />
          {STAGE_LABEL[value]}
        </button>
      )}
    >
      {(close) =>
        STAGES.map((s) => (
          <MenuItem
            key={s}
            active={s === value}
            icon={<StageGlyph stage={s} />}
            onSelect={() => {
              close();
              if (s !== value) onChange(s);
            }}
          >
            {STAGE_LABEL[s]}
          </MenuItem>
        ))
      }
    </Popover>
  );
}

export function StatusPicker({ value, onChange }: { value: ContentStatus; onChange: (s: ContentStatus) => void }) {
  return (
    <Popover
      width={220}
      trigger={({ toggle }) => (
        <button type="button" onClick={toggle} className={propButton}>
          <ContentStatusGlyph status={value} />
          {CONTENT_STATUS_LABEL[value]}
        </button>
      )}
    >
      {(close) =>
        CONTENT_STATUSES.map((s) => (
          <MenuItem
            key={s}
            active={s === value}
            icon={<ContentStatusGlyph status={s} />}
            onSelect={() => {
              close();
              if (s !== value) onChange(s);
            }}
          >
            {CONTENT_STATUS_LABEL[s]}
          </MenuItem>
        ))
      }
    </Popover>
  );
}

export function PriorityPicker({ value, onChange }: { value: Priority; onChange: (p: Priority) => void }) {
  return (
    <Popover
      width={200}
      trigger={({ toggle }) => (
        <button type="button" onClick={toggle} className={cn(propButton, value === "none" && "text-ink-faint")}>
          <PriorityGlyph priority={value} />
          {PRIORITY_LABEL[value]}
        </button>
      )}
    >
      {(close) =>
        [...PRIORITIES].reverse().map((p) => (
          <MenuItem
            key={p}
            active={p === value}
            icon={<PriorityGlyph priority={p} />}
            onSelect={() => {
              close();
              if (p !== value) onChange(p);
            }}
          >
            {PRIORITY_LABEL[p]}
          </MenuItem>
        ))
      }
    </Popover>
  );
}

/** One chip per platform: off (muted "+"), or on with its format. */
export function PlatformPicker({ value, onChange }: { value: ContentPlatform[]; onChange: (v: ContentPlatform[]) => void }) {
  const on = (p: Platform) => value.find((x) => x.platform === p);
  const set = (p: Platform, format: string | null) => {
    const rest = value.filter((x) => x.platform !== p);
    onChange(format ? [...rest, { platform: p, format }] : rest);
  };
  return (
    <div className="-ml-1 flex flex-wrap gap-1">
      {PLATFORMS.map((p) => {
        const current = on(p);
        if (!current) {
          return (
            <button
              key={p}
              type="button"
              onClick={() => set(p, PLATFORM_FORMATS[p][0]!.id)}
              className="flex h-[26px] items-center gap-1.5 rounded-ctl border border-dashed border-line-strong px-2 text-xs text-ink-faint transition-colors hover:border-ink-faint hover:text-ink-muted"
            >
              <Plus size={11} />
              {PLATFORM_LABEL[p]}
            </button>
          );
        }
        return (
          <Popover
            key={p}
            width={190}
            trigger={({ toggle }) => (
              <button
                type="button"
                onClick={toggle}
                className="flex h-[26px] items-center gap-1.5 rounded-ctl border border-line-strong bg-raised px-2 text-xs text-ink transition-colors hover:bg-hover"
              >
                <PlatformMark platform={p} />
                {PLATFORM_LABEL[p]}
                <span className="text-ink-faint">· {formatLabel(p, current.format)}</span>
              </button>
            )}
          >
            {(close) => (
              <>
                {PLATFORM_FORMATS[p].map((f) => (
                  <MenuItem
                    key={f.id}
                    active={f.id === current.format}
                    icon={<Check size={13} className={f.id === current.format ? "text-tally" : "text-transparent"} />}
                    onSelect={() => {
                      close();
                      set(p, f.id);
                    }}
                  >
                    {f.label}
                  </MenuItem>
                ))}
                <div className="my-1 h-px bg-line" />
                <MenuItem
                  onSelect={() => {
                    close();
                    set(p, null);
                  }}
                >
                  Remover {PLATFORM_LABEL[p]}
                </MenuItem>
              </>
            )}
          </Popover>
        );
      })}
    </div>
  );
}

export function SeriesPicker({
  value,
  name,
  onChange,
}: {
  value: string | null;
  name: string | null;
  onChange: (id: string | null) => void;
}) {
  const session = useSession();
  const [draft, setDraft] = useState("");
  const series = useQuery({ queryKey: [...qk.ideas, "series"], queryFn: () => listSeries(session) });
  return (
    <Popover
      width={260}
      trigger={({ toggle }) => (
        <button type="button" onClick={toggle} className={cn(propButton, !name && "text-ink-faint")}>
          {name ?? "Nenhuma série"}
        </button>
      )}
    >
      {(close) => (
        <div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!draft.trim()) return;
              try {
                const id = await createSeries(session, draft);
                onChange(id);
                setDraft("");
                close();
              } catch (err) {
                toast.error(errorMessage(err));
              }
            }}
          >
            <input
              data-autofocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Buscar ou criar série"
              className="mb-1 h-[30px] w-full rounded-[6px] bg-canvas px-2 text-sm outline-none placeholder:text-ink-faint"
            />
          </form>
          {series.data
            ?.filter((s) => s.name.toLocaleLowerCase().includes(draft.trim().toLocaleLowerCase()))
            .map((s) => (
              <MenuItem
                key={s.id}
                active={s.id === value}
                onSelect={() => {
                  close();
                  if (s.id !== value) onChange(s.id);
                }}
              >
                {s.name}
              </MenuItem>
            ))}
          {draft.trim() && !series.data?.some((s) => s.name.toLocaleLowerCase() === draft.trim().toLocaleLowerCase()) && (
            <p className="px-2 py-1.5 text-xs text-ink-faint">Enter cria a série “{draft.trim()}”</p>
          )}
          {value && (
            <MenuItem
              onSelect={() => {
                close();
                onChange(null);
              }}
            >
              Remover da série
            </MenuItem>
          )}
        </div>
      )}
    </Popover>
  );
}

// ─── History ────────────────────────────────────────────────────────────────

export function fileName(path: string): string {
  return fileNameOf(path);
}

function scheduleText(v: string): string {
  const [date, time] = v.split(" ");
  const d = fmt.dateShort(parseLocalDate(date!));
  return time ? `${d}, ${time}` : `${d} (dia inteiro)`;
}

function platformsText(v: string | null): string {
  if (!v) return "nenhuma";
  return v
    .split(",")
    .map((p) => {
      const [platform, format] = p.split(":") as [Platform, string];
      return `${PLATFORM_LABEL[platform] ?? platform} (${formatLabel(platform, format)})`;
    })
    .join(", ");
}

const stage = (v: string | null) => (v ? (STAGE_LABEL[v as Stage] ?? v) : "—");
const status = (v: string | null) => (v ? (CONTENT_STATUS_LABEL[v as ContentStatus] ?? v) : "—");
const day = (v: string | null) => (v ? fmt.date(parseLocalDate(v)) : "—");

export function describeHistory(e: HistoryEntry): string {
  switch (e.field) {
    case "created":
      return `Criado em ${stage(e.newValue)}`;
    case "title":
      return `Título alterado (antes: “${e.oldValue}”)`;
    case "stage":
      return `Movido de ${stage(e.oldValue)} para ${stage(e.newValue)}`;
    case "status":
      return `Status: ${status(e.oldValue)} → ${status(e.newValue)}`;
    case "priority":
      return `Prioridade: ${PRIORITY_LABEL[e.oldValue as Priority] ?? e.oldValue} → ${PRIORITY_LABEL[e.newValue as Priority] ?? e.newValue}`;
    case "schedule":
      if (!e.newValue) return "Data removida";
      if (!e.oldValue) return `Agendado para ${scheduleText(e.newValue)}`;
      return `Data: ${scheduleText(e.oldValue)} → ${scheduleText(e.newValue)}`;
    case "due":
      return e.newValue ? `Prazo definido para ${day(e.newValue)}` : "Prazo removido";
    case "published":
      return `Data de publicação: ${day(e.newValue)}`;
    case "platforms":
      return `Plataformas: ${platformsText(e.newValue)}`;
    case "file":
      return e.newValue ? `Arquivo vinculado: ${fileName(e.newValue)}` : "Arquivo desvinculado";
    case "series":
      return e.newValue ? `Série: ${e.newValue}` : "Removido da série";
    case "task_added":
      return `Subtarefa adicionada: ${e.newValue}`;
    case "task_done":
      return `Subtarefa concluída: ${e.newValue}`;
    case "task_reopened":
      return `Subtarefa reaberta: ${e.newValue}`;
    case "task_removed":
      return `Subtarefa removida: ${e.oldValue}`;
    case "restored":
      return "Restaurado após exclusão";
  }
}

/** A stage move also changes the derived status at the same instant: show one line. */
export function compactHistory(entries: HistoryEntry[]): HistoryEntry[] {
  return entries.filter(
    (e) => !(e.field === "status" && entries.some((o) => o.field === "stage" && o.at === e.at)),
  );
}
