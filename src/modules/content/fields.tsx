import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { minutesLabel, parseMinutes } from "@/lib/zoned";

const fieldClass =
  "h-[28px] rounded-ctl border border-transparent bg-transparent px-2 text-sm text-ink tabular outline-none transition-colors hover:bg-hover focus:border-line-strong focus:bg-canvas";

function validDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const y = Number(v.slice(0, 4));
  return y >= 1970 && y <= 2200;
}

/**
 * Native date input that commits once the value is a complete, plausible date
 * (typing "2026" passes through 0002, 0020… which must not be saved), after a
 * short pause or on blur. Esc reverts.
 */
export function DateField({
  value,
  onCommit,
  label,
  max,
  className,
  immediate,
}: {
  value: string | null;
  onCommit: (v: string | null) => void;
  label: string;
  max?: string;
  className?: string;
  /** Form state rather than a saved field: report every complete value at once. */
  immediate?: boolean;
}) {
  const [draft, setDraft] = useState(value ?? "");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => setDraft(value ?? ""), [value]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const commit = (v: string) => {
    clearTimeout(timer.current);
    if (v === (value ?? "")) return;
    if (v === "") onCommit(null);
    else if (validDate(v)) onCommit(v);
  };

  return (
    <input
      type="date"
      aria-label={label}
      value={draft}
      max={max}
      onChange={(e) => {
        const v = e.target.value;
        setDraft(v);
        clearTimeout(timer.current);
        if (immediate) commit(v);
        else timer.current = setTimeout(() => commit(v), 900);
      }}
      onBlur={() => commit(draft)}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit(draft);
        if (e.key === "Escape") {
          e.stopPropagation();
          clearTimeout(timer.current);
          setDraft(value ?? "");
        }
      }}
      className={cn(fieldClass, "w-[136px]", className)}
    />
  );
}

/** Time of day as minutes since midnight; empty means "dia inteiro". */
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
  useEffect(() => setDraft(remote), [remote]);
  const commit = () => {
    if (draft === remote) return;
    if (draft === "") return onCommit(null);
    const m = parseMinutes(draft);
    if (m != null) onCommit(m);
    else setDraft(remote);
  };
  return (
    <input
      type="time"
      aria-label={label}
      value={draft}
      step={300}
      onChange={(e) => {
        setDraft(e.target.value);
        if (immediate) {
          const m = e.target.value === "" ? null : parseMinutes(e.target.value);
          if (e.target.value === "" || m != null) onCommit(m);
        }
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") {
          e.stopPropagation();
          setDraft(remote);
        }
      }}
      className={cn(fieldClass, "w-[92px]", className)}
    />
  );
}
