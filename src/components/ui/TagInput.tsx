import { useId, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

interface TagInputProps {
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
  placeholder?: string;
  className?: string;
  /** Shown before each chip; "#" for tags, "" for plain topics. */
  prefix?: string;
  /** Word used in the remove button's label ("Remover tag X"). */
  noun?: string;
  /** Stop accepting new chips at this count. */
  max?: number;
  "aria-label"?: string;
}

/** Tags as chips. Enter or comma adds, Backspace on empty input removes the last. */
export function TagInput({
  value,
  onChange,
  suggestions = [],
  placeholder = "Adicionar tag",
  className,
  prefix = "#",
  noun = "tag",
  max,
  "aria-label": ariaLabel,
}: TagInputProps) {
  const full = max !== undefined && value.length >= max;
  const [draft, setDraft] = useState("");
  const listId = useId();
  const add = (raw: string) => {
    const name = raw.trim().replace(/^#+/, "").trim();
    if (!name || full) return setDraft("");
    if (!value.some((t) => t.toLocaleLowerCase() === name.toLocaleLowerCase())) onChange([...value, name]);
    setDraft("");
  };
  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)}>
      {value.map((t) => (
        <span key={t} className="group inline-flex h-[22px] items-center gap-1 rounded-chip bg-active pr-1 pl-1.5 text-xs text-ink-muted">
          {prefix && <span className="text-ink-faint">{prefix}</span>}
          {t}
          <button
            type="button"
            aria-label={`Remover ${noun} ${t}`}
            onClick={() => onChange(value.filter((x) => x !== t))}
            className="rounded-[3px] text-ink-faint hover:text-ink"
          >
            <X size={11} />
          </button>
        </span>
      ))}
      <input
        list={listId}
        aria-label={ariaLabel}
        disabled={full}
        value={draft}
        onChange={(e) => {
          const v = e.target.value;
          if (v.endsWith(",")) add(v.slice(0, -1));
          else setDraft(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add(draft);
          } else if (e.key === "Backspace" && !draft && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => add(draft)}
        placeholder={value.length ? "" : placeholder}
        hidden={full}
        className="h-[22px] min-w-[90px] flex-1 bg-transparent text-xs text-ink outline-none placeholder:text-ink-faint"
      />
      <datalist id={listId}>
        {suggestions
          .filter((s) => !value.some((v) => v.toLocaleLowerCase() === s.toLocaleLowerCase()))
          .map((s) => (
            <option key={s} value={s} />
          ))}
      </datalist>
    </div>
  );
}
