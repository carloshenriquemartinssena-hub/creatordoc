import type { ReactNode } from "react";
import { CircleHelp } from "lucide-react";
import { hintText, moduleById } from "@/app/modules";
import { useRoute } from "@/app/router";
import { Popover } from "@/components/ui/Popover";

/** "Para que serve?": what the screen is for and the first step, in plain Portuguese. */
function ModuleHelp({ title }: { title: string }) {
  const route = useRoute();
  const m = moduleById(route.module);
  if (m.name !== title || !m.help) return null;
  return (
    <Popover
      width={320}
      trigger={({ toggle, open }) => (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className="inline-flex h-6 items-center gap-1 rounded-ctl px-1.5 text-xs text-ink-faint transition-colors hover:bg-hover hover:text-ink-muted"
        >
          <CircleHelp size={13} aria-hidden />
          Para que serve?
        </button>
      )}
    >
      {() => (
        <div className="space-y-2 p-3 text-[13px] leading-relaxed">
          <p className="font-medium text-ink">
            {m.name}
            {m.hint !== m.name && <span className="font-normal text-ink-muted"> — {hintText(m).charAt(0).toLowerCase() + hintText(m).slice(1)}</span>}
          </p>
          <p className="text-ink-muted">{m.help.what}</p>
          <p className="text-ink-muted">
            <span className="text-ink">Primeiro passo: </span>
            {m.help.first}
          </p>
        </div>
      )}
    </Popover>
  );
}

export function PageHeader({ title, children, meta }: { title: string; children?: ReactNode; meta?: ReactNode }) {
  return (
    <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-5 max-md:px-4 max-md:py-2">
      <h1 className="condensed text-[17px] font-semibold tracking-[-0.01em]">{title}</h1>
      <ModuleHelp title={title} />
      {meta && <div className="text-xs text-ink-faint">{meta}</div>}
      <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>
    </header>
  );
}
