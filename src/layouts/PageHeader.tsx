import type { ReactNode } from "react";

export function PageHeader({ title, children, meta }: { title: string; children?: ReactNode; meta?: ReactNode }) {
  return (
    <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-5 max-md:px-4 max-md:py-2">
      <h1 className="condensed text-[17px] font-semibold tracking-[-0.01em]">{title}</h1>
      {meta && <div className="text-xs text-ink-faint">{meta}</div>}
      <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>
    </header>
  );
}
