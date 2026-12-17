import { PlatformMark } from "@/components/ui/Glyph";
import { cn } from "@/lib/cn";
import { PLATFORM_LABEL, PLATFORMS, type Platform } from "@/services/repos/content";

/** Segmented control: all platforms, or one. */
export function PlatformFilter({ value, onChange }: { value: Platform | null; onChange: (p: Platform | null) => void }) {
  const option = (active: boolean) =>
    cn(
      "flex h-[24px] items-center gap-1.5 rounded-[4px] px-2 text-xs transition-colors",
      active ? "bg-active text-ink" : "text-ink-faint hover:text-ink-muted",
    );
  return (
    <div role="radiogroup" aria-label="Filtrar por plataforma" className="flex rounded-ctl border border-line p-0.5">
      <button type="button" role="radio" aria-checked={value === null} onClick={() => onChange(null)} className={option(value === null)}>
        Todas
      </button>
      {PLATFORMS.map((p) => (
        <button
          key={p}
          type="button"
          role="radio"
          aria-checked={value === p}
          title={PLATFORM_LABEL[p]}
          onClick={() => onChange(value === p ? null : p)}
          className={option(value === p)}
        >
          <PlatformMark platform={p} muted={value !== null && value !== p} />
          <span className="hidden xl:inline">{PLATFORM_LABEL[p]}</span>
        </button>
      ))}
    </div>
  );
}
