import { cn } from "@/lib/cn";

export const isMac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);
export const MOD = isMac ? "⌘" : "Ctrl";

export function Kbd({ children, className }: { children: string; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] border border-line-strong bg-canvas px-1 font-mono text-[10.5px] leading-none text-ink-muted",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
