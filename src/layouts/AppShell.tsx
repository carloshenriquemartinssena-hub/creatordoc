import { useEffect } from "react";
import { openDialog, useDialogState } from "@/app/actions";
import { moduleById } from "@/app/modules";
import { useRoute } from "@/app/router";
import { Toaster } from "@/components/ui/Toast";
import { ContentCalendar } from "@/modules/calendar/ContentCalendar";
import { NewContentDialog } from "@/modules/content/NewContentDialog";
import { IdeaVault } from "@/modules/ideavault/IdeaVault";
import { NewIdeaDialog } from "@/modules/ideavault/NewIdeaDialog";
import { LogActivityDialog } from "@/modules/overview/LogActivityDialog";
import { Overview } from "@/modules/overview/Overview";
import { PlannedModule } from "@/modules/planned/PlannedModule";
import { ProductionBoard } from "@/modules/production/ProductionBoard";
import { LogSessionDialog } from "@/modules/productivity/LogSessionDialog";
import { Productivity } from "@/modules/productivity/Productivity";
import { Preflight } from "@/modules/preflight/Preflight";
import { Experiments } from "@/modules/experiments/Experiments";
import { AssetManager } from "@/modules/assets/AssetManager";
import { Templates } from "@/modules/templates/Templates";
import { Settings } from "@/modules/settings/Settings";
import { Strategy } from "@/modules/strategy/Strategy";
import { PolicyNotice } from "@/modules/policy/PolicyNotice";
import { Tour } from "@/modules/tour/TourLayer";
import { useApp } from "@/app/session-context";
import { checkForUpdates } from "@/services/updates";
import { useNotifier } from "@/services/useNotifier";
import { CommandPalette } from "./CommandPalette";
import { Sidebar } from "./Sidebar";

function ModuleView() {
  const route = useRoute();
  const m = moduleById(route.module);
  if (m.status !== "available") return <PlannedModule module={m} />;
  switch (m.id) {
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
    case "strategy":
      return <Strategy />;
    case "preflight":
      return <Preflight />;
    case "experiments":
      return <Experiments />;
    case "assets":
      return <AssetManager />;
    case "templates":
      return <Templates />;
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

  // One quiet check a little after start, only if the user allows it.
  useEffect(() => {
    if (!autoCheck) return;
    const t = setTimeout(() => void checkForUpdates({ silent: true }), 8000);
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
    <div className="flex h-full">
      <Sidebar onOpenPalette={() => openDialog("palette")} />
      <main className="min-w-0 flex-1">
        <ModuleView />
      </main>
      <CommandPalette open={dialog === "palette"} onClose={close} />
      <NewIdeaDialog open={dialog === "new-idea"} onClose={close} />
      <NewContentDialog open={dialog === "new-content"} onClose={close} preset={preset} />
      <LogActivityDialog open={dialog === "log-activity"} onClose={close} initialDate={preset.date} />
      <LogSessionDialog open={dialog === "log-session"} onClose={close} initialDate={preset.date} initialContentId={preset.contentId} />
      <PolicyNotice />
      <Tour />
      <Toaster />
    </div>
  );
}
