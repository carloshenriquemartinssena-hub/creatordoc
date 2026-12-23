import { useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * The left filter rail of a module. On phones it folds into one "Filtros"
 * button that opens the same list downwards, instead of a strip that scrolls
 * sideways; picking a filter closes it again.
 */
export function FilterRail({ current, children, label = "Filtros" }: { current?: string; children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="border-b border-line px-4 py-2 md:hidden">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex h-10 w-full items-center gap-2 rounded-ctl border border-line-strong bg-raised px-3 text-left text-[14px]"
        >
          <SlidersHorizontal size={15} className="text-ink-muted" aria-hidden />
          <span className="text-ink-muted">{label}:</span>
          <span className="min-w-0 flex-1 truncate font-medium">{current ?? "Todos"}</span>
          <ChevronDown size={16} className={cn("text-ink-muted transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </div>
      <nav
        aria-label={label}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("button")) setOpen(false);
        }}
        className={cn(
          "w-[212px] shrink-0 overflow-y-auto border-r border-line px-3 py-3",
          "max-md:max-h-[55vh] max-md:w-full max-md:border-r-0 max-md:border-b max-md:px-4",
          !open && "max-md:hidden",
        )}
      >
        {children}
      </nav>
    </>
  );
}
