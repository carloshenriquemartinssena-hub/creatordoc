import { CalendarDays, Infinity as InfinityIcon, Plus, ScanSearch, Sun } from "lucide-react";
import { openDialog } from "@/app/actions";
import type { ModuleId } from "@/app/modules";
import { navigate, useRoute } from "@/app/router";
import { cn } from "@/lib/cn";

const TABS: { id: ModuleId; label: string; icon: typeof Sun }[] = [
  { id: "today", label: "Hoje", icon: Sun },
  { id: "suggestions", label: "Ideias", icon: InfinityIcon },
  { id: "calendar", label: "Agenda", icon: CalendarDays },
  { id: "preflight", label: "Preflight", icon: ScanSearch },
];

function Tab({ id, label, icon: Icon }: (typeof TABS)[number]) {
  const route = useRoute();
  const active = route.module === id;
  return (
    <button
      type="button"
      onClick={() => navigate({ module: id })}
      aria-current={active ? "page" : undefined}
      className={cn("flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", active ? "text-tally" : "text-ink-faint")}
    >
      <Icon size={21} strokeWidth={active ? 2.2 : 1.8} aria-hidden />
      {label}
    </button>
  );
}

/** Phones: the main places at the thumb, with "+" (video to post) in the middle. */
export function MobileTabBar() {
  return (
    <nav aria-label="Atalhos" className="flex shrink-0 items-center border-t border-line bg-chrome px-2 pb-[env(safe-area-inset-bottom)] md:hidden">
      <Tab {...TABS[0]!} />
      <Tab {...TABS[1]!} />
      <div className="flex flex-1 justify-center">
        <button
          type="button"
          onClick={() => openDialog("quick-create")}
          aria-label="Criar a partir de um vídeo"
          className="today-btn grid size-[52px] place-items-center rounded-[17px] bg-tally text-tally-ink shadow-float"
        >
          <Plus size={24} strokeWidth={2.6} aria-hidden />
        </button>
      </div>
      <Tab {...TABS[2]!} />
      <Tab {...TABS[3]!} />
    </nav>
  );
}
