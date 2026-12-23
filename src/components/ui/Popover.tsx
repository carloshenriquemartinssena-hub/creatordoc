import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

interface PopoverProps {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "start" | "end";
  width?: number;
}

/**
 * Floating panel anchored to its trigger. Positioned with `fixed` so scroll
 * containers (inspector, dialogs) never clip it; flips above the trigger when
 * there is no room below.
 */
export function Popover({ trigger, children, align = "start", width = 220 }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) return setPos(null);
    const anchor = ref.current?.getBoundingClientRect();
    const p = panel.current;
    if (!anchor || !p) return;
    const h = p.offsetHeight;
    const below = window.innerHeight - anchor.bottom;
    const top = below < h + 12 && anchor.top > below ? anchor.top - h - 4 : anchor.bottom + 4;
    let left = align === "end" ? anchor.right - width : anchor.left;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    setPos({ top: Math.max(8, top), left });
    // The panel is hidden until positioned, so React's autoFocus cannot work:
    // fields that should take focus are marked with data-autofocus.
    requestAnimationFrame(() => p.querySelector<HTMLElement>("[data-autofocus]")?.focus());
  }, [open, align, width]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !panel.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    // A fixed panel would drift away from its trigger on scroll: close instead.
    // Only when the trigger really moved: a scroll event that arrives just after
    // opening (a container finishing its own scroll) must not close the panel.
    const start = ref.current?.getBoundingClientRect();
    const onScroll = (e: Event) => {
      if (panel.current?.contains(e.target as Node)) return;
      const now = ref.current?.getBoundingClientRect();
      if (e.type === "resize" || !start || !now || Math.abs(now.top - start.top) > 2 || Math.abs(now.left - start.left) > 2) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && (
        <div
          ref={panel}
          style={{ width, top: pos?.top ?? 0, left: pos?.left ?? 0, visibility: pos ? "visible" : "hidden" }}
          className={cn("fixed z-50 animate-pop rounded-panel border border-line-strong bg-raised p-1 shadow-float")}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function MenuItem({
  children,
  onSelect,
  active,
  icon,
  hint,
}: {
  children: ReactNode;
  onSelect: () => void;
  active?: boolean;
  icon?: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "flex h-[30px] w-full items-center gap-2 rounded-[6px] px-2 text-left text-sm transition-colors hover:bg-hover",
        active ? "text-ink" : "text-ink-muted hover:text-ink",
      )}
    >
      {icon}
      <span className="flex-1 truncate">{children}</span>
      {hint}
    </button>
  );
}
