import type { ReactNode } from "react";

export function PageHeader({ title, children, meta }: { title: string; children?: ReactNode; meta?: ReactNode }) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line px-5">
      <h1 className="condensed text-[17px] font-semibold tracking-[-0.01em]">{title}</h1>
      {meta && <div className="text-xs text-ink-faint">{meta}</div>}
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </header>
  );
}
