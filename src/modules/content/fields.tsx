import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useApp } from "@/app/session-context";
import { IconButton } from "@/components/ui/Button";
import { Popover } from "@/components/ui/Popover";
import { cn } from "@/lib/cn";
import { parseDateInput, parseTimeInput } from "@/lib/parse";
import { fmt, localDate, parseLocalDate } from "@/lib/time";
import { minutesLabel } from "@/lib/zoned";
import { periodLabel, shiftDate, shiftMonth, visibleRange, weekdayLabels } from "../calendar/dates";

/*
 * Own date and time pickers instead of <input type="date|time">: the native
 * ones differ per engine (WebKit even shows today's date in an empty field)
 * and follow the OS locale rather than the app's pt-BR.
 */

const trigger =
  "flex h-[28px] items-center gap-2 whitespace-nowrap rounded-ctl px-2 text-sm tabular transition-colors hover:bg-hover";

export function DateField({
  value,
  onCommit,
  label,
  max,
  className,
  placeholder = "Sem data",
}: {
  value: string | null;
  onCommit: (v: string | null) => void;
  label: string;
  max?: string;
  className?: string;
  placeholder?: string;
}) {
  const { session, settings } = useApp();
  const today = localDate(session.now());
  return (
    <Popover
      width={256}
      trigger={({ toggle, open }) => (
        <button
          type="button"
          aria-label={value ? `${label}: ${fmt.date(parseLocalDate(value))}` : label}
          aria-expanded={open}
          onClick={toggle}
          className={cn(trigger, value ? "text-ink" : "text-ink-faint", className)}
        >
          {value ? fmt.date(parseLocalDate(value)) : placeholder}
        </button>
      )}
    >
      {(close) => (
        <DatePanel
          value={value}
          today={today}
          max={max}
          weekStartsOn={settings["general.weekStartsOn"]}
          onPick={(v) => {
            close();
            if (v !== value) onCommit(v);
          }}
        />
      )}
    </Popover>
  );
}

function DatePanel({
  value,
  today,
  max,
  weekStartsOn,
  onPick,
}: {
  value: string | null;
  today: string;
  max?: string;
  weekStartsOn: 0 | 1;
  onPick: (v: string | null) => void;
}) {
  const [month, setMonth] = useState(value ?? today);
  const [text, setText] = useState("");
  const [error, setError] = useState(false);
  const { days } = useMemo(() => visibleRange("month", month, weekStartsOn), [month, weekStartsOn]);
  const current = parseLocalDate(month).getMonth();
  const allowed = (d: string) => !max || d <= max;

  return (
    <div className="p-1.5">
      <input
        data-autofocus
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError(false);
          const d = parseDateInput(e.target.value, today);
          if (d) setMonth(d);
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          // Also keeps a surrounding form (new-content dialog) from submitting.
          e.preventDefault();
          e.stopPropagation();
          const d = parseDateInput(text, today);
          if (d && allowed(d)) onPick(d);
          else setError(true);
        }}
        placeholder="dd/mm/aaaa, hoje, amanhã…"
        aria-label="Digitar data"
        aria-invalid={error}
        className={cn(
          "h-[30px] w-full rounded-[6px] border bg-canvas px-2 text-sm outline-none placeholder:text-ink-faint",
          error ? "border-danger/70" : "border-transparent focus:border-line-strong",
        )}
      />
      {error && <p className="px-1 pt-1 text-xs text-danger">{max ? "Data inválida ou no futuro." : "Data não reconhecida."}</p>}
      <div className="mt-2 flex items-center px-1">
        <span className="flex-1 text-[13px] font-medium">{periodLabel("month", month, weekStartsOn)}</span>
        <IconButton label="Mês anterior" onClick={() => setMonth(shiftMonth(month, -1))}>
          <ChevronLeft size={14} />
        </IconButton>
        <IconButton label="Próximo mês" onClick={() => setMonth(shiftMonth(month, 1))}>
          <ChevronRight size={14} />
        </IconButton>
      </div>
      <div className="mt-1 grid grid-cols-7 text-center">
        {weekdayLabels(weekStartsOn).map((w) => (
          <span key={w} className="py-1 text-[11px] text-ink-faint">
            {w.charAt(0).toUpperCase()}
          </span>
        ))}
        {days.map((d) => {
          const date = parseLocalDate(d);
          const outside = date.getMonth() !== current;
          const selected = d === value;
          return (
            <button
              key={d}
              type="button"
              disabled={!allowed(d)}
              onClick={() => onPick(d)}
              aria-pressed={selected}
              aria-label={fmt.date(date)}
              className={cn(
                "mx-auto flex size-[30px] items-center justify-center rounded-[6px] text-[12.5px] tabular transition-colors disabled:opacity-25",
                selected
                  ? "bg-tally font-semibold text-tally-ink"
                  : d === today
                    ? "text-tally ring-1 ring-tally/40 hover:bg-hover"
                    : outside
                      ? "text-ink-faint hover:bg-hover"
                      : "text-ink hover:bg-hover",
              )}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex items-center gap-1 border-t border-line pt-1.5">
        <QuickPick label="Hoje" onClick={() => onPick(today)} />
        {allowed(shiftDate(today, 1)) && <QuickPick label="Amanhã" onClick={() => onPick(shiftDate(today, 1))} />}
        {allowed(shiftDate(today, 7)) && <QuickPick label="+1 semana" onClick={() => onPick(shiftDate(today, 7))} />}
        {value && (
          <button type="button" onClick={() => onPick(null)} className="ml-auto h-[26px] rounded-ctl px-2 text-xs text-ink-faint hover:bg-hover hover:text-danger">
            Remover
          </button>
        )}
      </div>
    </div>
  );
}

function QuickPick({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="h-[26px] rounded-ctl px-2 text-xs text-ink-muted hover:bg-hover hover:text-ink">
      {label}
    </button>
  );
}

/**
 * Time of day as minutes since midnight; empty means "dia inteiro". Accepts
 * "9", "930", "9h30", "09:30". With `immediate`, every complete value is
 * reported as it is typed (form state); otherwise on blur or Enter.
 */
export function TimeField({
  value,
  onCommit,
  label,
  className,
  immediate,
}: {
  value: number | null;
  onCommit: (v: number | null) => void;
  label: string;
  className?: string;
  immediate?: boolean;
}) {
  const remote = value == null ? "" : minutesLabel(value);
  const [draft, setDraft] = useState(remote);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => setDraft(remote), [remote]);

  const commit = () => {
    const m = draft.trim() === "" ? null : parseTimeInput(draft);
    if (draft.trim() !== "" && m == null) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setDraft(m == null ? "" : minutesLabel(m));
    if (m !== value) onCommit(m);
  };

  return (
    <input
      value={draft}
      aria-label={label}
      aria-invalid={invalid}
      placeholder="--:--"
      inputMode="numeric"
      onChange={(e) => {
        setDraft(e.target.value);
        setInvalid(false);
        if (immediate) {
          const raw = e.target.value.trim();
          const m = raw === "" ? null : parseTimeInput(raw);
          if (raw === "" || m != null) onCommit(m);
        }
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          commit();
        }
        if (e.key === "Escape") {
          e.stopPropagation();
          setDraft(remote);
          setInvalid(false);
        }
      }}
      title="Ex.: 9, 930, 18h30. Vazio = dia inteiro."
      className={cn(
        "h-[28px] w-[64px] rounded-ctl border bg-transparent px-2 text-sm text-ink tabular outline-none transition-colors placeholder:text-ink-faint hover:bg-hover focus:bg-canvas",
        invalid ? "border-danger/70" : "border-transparent focus:border-line-strong",
        className,
      )}
    />
  );
}
