import { useEffect, useState } from "react";
import { DonateDialog } from "@/modules/donate/DonateDialog";
import { Menu } from "lucide-react";
import { BrandLockup } from "@/components/ui/Brand";
import { openDialog, useDialogState } from "@/app/actions";
import { moduleById } from "@/app/modules";
import { navigate, useRoute } from "@/app/router";
import { Toaster, toast } from "@/components/ui/Toast";
import { ContentCalendar } from "@/modules/calendar/ContentCalendar";
import { NewContentDialog } from "@/modules/content/NewContentDialog";
import { QuickCreateDialog } from "@/modules/quick/QuickCreateDialog";
import { IdeaVault } from "@/modules/ideavault/IdeaVault";
import { NewIdeaDialog } from "@/modules/ideavault/NewIdeaDialog";
import { LogActivityDialog } from "@/modules/overview/LogActivityDialog";
import { Overview } from "@/modules/overview/Overview";
import { Today } from "@/modules/today/Today";
import { Store } from "@/modules/store/Store";
import { Community } from "@/modules/community/Community";
import { PlannedModule } from "@/modules/planned/PlannedModule";
import { ProductionBoard } from "@/modules/production/ProductionBoard";
import { LogSessionDialog } from "@/modules/productivity/LogSessionDialog";
import { Productivity } from "@/modules/productivity/Productivity";
import { Preflight } from "@/modules/preflight/Preflight";
import { Desflopa } from "@/modules/desflopa/Desflopa";
import { Experiments } from "@/modules/experiments/Experiments";
import { AssetManager } from "@/modules/assets/AssetManager";
import { Templates } from "@/modules/templates/Templates";
import { CarouselStudio } from "@/modules/carousel/CarouselStudio";
import { Publisher } from "@/modules/publisher/Publisher";
import { Analytics } from "@/modules/analytics/Analytics";
import { Settings } from "@/modules/settings/Settings";
import { Strategy } from "@/modules/strategy/Strategy";
import { Suggestions } from "@/modules/suggestions/Suggestions";
import { Assistant } from "@/modules/assistant/Assistant";
import { PolicyNotice } from "@/modules/policy/PolicyNotice";
import { Tour } from "@/modules/tour/TourLayer";
import { useApp } from "@/app/session-context";
import { checkForUpdates, currentUpdateState } from "@/services/updates";
import { useNotifier } from "@/services/useNotifier";
import { CommandPalette } from "./CommandPalette";
import { MobileTabBar } from "./MobileTabBar";
import { Sidebar } from "./Sidebar";

function ModuleView() {
  const route = useRoute();
  const m = moduleById(route.module);
  if (m.status !== "available") return <PlannedModule module={m} />;
  switch (m.id) {
    case "today":
      return <Today />;
    case "overview":
      return <Overview />;
    case "ideavault":
      return <IdeaVault />;
    case "calendar":
      return <ContentCalendar />;
    case "production":
      return <ProductionBoard />;
    case "productivity":
      return <Productivity />;
    case "suggestions":
      return <Suggestions />;
    case "assistant":
      return <Assistant />;
    case "strategy":
      return <Strategy />;
    case "preflight":
      return <Preflight />;
    case "desflopa":
      return <Desflopa />;
    case "experiments":
      return <Experiments />;
    case "assets":
      return <AssetManager />;
    case "templates":
      return <Templates />;
    case "carousel":
      return <CarouselStudio />;
    case "publisher":
      return <Publisher />;
    case "analytics":
      return <Analytics />;
    case "store":
      return <Store />;
    case "community":
      return <Community />;
    case "settings":
      return <Settings />;
    default:
      return <PlannedModule module={m} />;
  }
}

export function AppShell() {
  const { dialog, ...preset } = useDialogState();
  const close = () => openDialog(null);
  const { settings } = useApp();
  const autoCheck = settings["updates.autoCheck"];
  useNotifier();
  const route = useRoute();
  const [navOpen, setNavOpen] = useState(false);
  // The drawer (phones and narrow windows) closes when a module is chosen.
  useEffect(() => setNavOpen(false), [route.module, route.item]);
  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setNavOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen]);

  // One quiet check a little after start, only if the user allows it.
  useEffect(() => {
    if (!autoCheck) return;
    const t = setTimeout(async () => {
      await checkForUpdates({ silent: true });
      const u = currentUpdateState();
      // On the phone the sidebar is hidden in the drawer: say it where it is seen.
      if (u.status === "available") {
        toast.ok(`Versão ${u.version} do IMUNIXX disponível`, {
          label: "Atualizar",
          run: () => navigate({ module: "settings", item: "updates" }),
        });
      }
    }, 8000);
    return () => clearTimeout(t);
  }, [autoCheck]);

  // Global shortcuts. Single letters only fire when no field has focus.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openDialog(dialog === "palette" ? null : "palette");
        return;
      }
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable], dialog[open]") || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        openDialog("new-idea");
      }
      if (e.key.toLowerCase() === "c") {
        e.preventDefault();
        openDialog("new-content");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog]);

  return (
    <div className="flex h-full max-md:flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-chrome px-2 md:hidden">
        <button
          type="button"
          onClick={() => setNavOpen(true)}
          aria-label="Abrir menu"
          aria-expanded={navOpen}
          aria-controls="app-nav"
          className="grid size-10 place-items-center rounded-ctl text-ink-muted hover:bg-hover hover:text-ink"
        >
          <Menu size={20} />
        </button>
        <BrandLockup size={22} nameClassName="condensed text-[15px]" />
      </div>
      {navOpen && <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={() => setNavOpen(false)} aria-hidden />}
      <Sidebar onOpenPalette={() => openDialog("palette")} open={navOpen} onClose={() => setNavOpen(false)} />
      <main className="min-h-0 min-w-0 flex-1 max-md:overflow-x-auto">
        <ModuleView />
      </main>
      <MobileTabBar />
      <CommandPalette open={dialog === "palette"} onClose={close} />
      <NewIdeaDialog open={dialog === "new-idea"} onClose={close} />
      <NewContentDialog open={dialog === "new-content"} onClose={close} preset={preset} />
      <QuickCreateDialog open={dialog === "quick-create"} onClose={close} />
      <LogActivityDialog open={dialog === "log-activity"} onClose={close} initialDate={preset.date} />
      <LogSessionDialog open={dialog === "log-session"} onClose={close} initialDate={preset.date} initialContentId={preset.contentId} />
      <DonateDialog open={dialog === "donate"} onClose={close} />
      <PolicyNotice />
      <Tour />
      <Toaster />
    </div>
  );
}
