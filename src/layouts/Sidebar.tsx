import { BrandLockup } from "@/components/ui/Brand";
import { DonateButton } from "@/modules/donate/DonateDialog";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Search, X } from "lucide-react";
import { useState } from "react";
import { useApp } from "@/app/session-context";
import { ESSENTIAL_ORDER, GROUP_LABEL, hintText, MODULES, STATUS_LABEL, moduleById, type ModuleDef } from "@/app/modules";
import { navigate, useRoute } from "@/app/router";
import { qk } from "@/app/queries";
import { ModuleStatusGlyph } from "@/components/ui/Glyph";
import { Kbd, MOD } from "@/components/ui/Kbd";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/time";
import { DEV_FEATURES_BUILD } from "@/app/features";
import { browserPersistent } from "@/services/db/previewState";
import { isDesktop, native } from "@/services/native";
import { useUpdateState } from "@/services/updates";
import { BETA } from "@/app/links";
import { BetaBadge } from "@/components/ui/BetaBadge";
import { TrialChip } from "@/modules/license/parts";

function NavItem({ m, active }: { m: ModuleDef; active: boolean }) {
  const Icon = m.icon;
  const muted = m.status !== "available";
  return (
    <button
      type="button"
      onClick={() => navigate({ module: m.id })}
      data-tour={`nav-${m.id}`}
      aria-current={active ? "page" : undefined}
      title={muted ? `${m.name} · ${STATUS_LABEL[m.status]}` : m.hint}
      className={cn(
        "group flex min-h-[34px] w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[13.5px] transition-colors max-md:py-1",
        active ? "bg-active font-medium text-ink" : "text-ink-muted hover:bg-hover hover:text-ink",
        muted && !active && "text-ink-faint",
      )}
    >
      <Icon size={15} strokeWidth={1.75} className={cn(active ? "text-tally" : muted ? "text-ink-faint" : "text-ink-muted group-hover:text-ink")} />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{m.name}</span>
        {/* Phones have no hover: the Portuguese explanation shows under the name. */}
        {m.hint && m.hint !== m.name && <span className="block truncate text-[11px] text-ink-faint first-letter:uppercase md:hidden">{hintText(m)}</span>}
      </span>
      <ModuleStatusGlyph status={m.status} />
    </button>
  );
}

/** A new version waits for the user; installing happens in Settings → Atualizações. */
function UpdateNotice() {
  const u = useUpdateState();
  if (u.status !== "available") return null;
  return (
    <button
      type="button"
      onClick={() => navigate({ module: "settings", item: "updates" })}
      className="mb-1.5 flex w-full items-center gap-2 text-left text-ink-muted hover:text-ink"
    >
      <span className="size-1.5 shrink-0 rounded-full bg-tally" aria-hidden />
      Versão <span className="tabular">{u.version}</span> disponível
    </button>
  );
}

function BackupStatus() {
  const { data } = useQuery({ queryKey: qk.backups, queryFn: native.backupList, enabled: isDesktop });
  if (DEV_FEATURES_BUILD) {
    // CI checks that this text exists only in development builds (ADR 0004).
    return <span className="text-tally">Build de desenvolvimento · recursos não liberados ativos</span>;
  }
  if (!isDesktop) {
    return <span>{browserPersistent() ? "Pré-visualização no navegador" : "Pré-visualização · dados não são salvos"}</span>;
  }
  const last = data?.find((b) => b.kind === "manual" || b.kind === "auto");
  return (
    <button type="button" onClick={() => navigate({ module: "settings", item: "backup" })} className="text-left hover:text-ink-muted">
      {last ? `Último backup ${fmt.relative(last.createdAt)}` : "Nenhum backup ainda"}
    </button>
  );
}

export function Sidebar({ onOpenPalette, open = false, onClose }: { onOpenPalette: () => void; open?: boolean; onClose?: () => void }) {
  const route = useRoute();
  const { settings: prefs } = useApp();
  const all = prefs["nav.allTools"];
  const hidden = new Set(prefs["nav.hidden"]);
  const shown = (m: { id: string }) => !hidden.has(m.id) || m.id === route.module;
  const current = moduleById(route.module);
  const [moreOpen, setMoreOpen] = useState(false);
  // A tool opened from search or a link shows where it lives.
  const showMore = moreOpen || (!current.essential && current.id !== "settings");
  const groups = (["create", "improve", "distribute", "library"] as const).map((g) => ({
    g,
    items: MODULES.filter((m) => m.group === g && shown(m)),
  }));
  const essentials = ESSENTIAL_ORDER.map((id) => moduleById(id)).filter(shown);
  const extras = MODULES.filter((m) => !m.essential && m.id !== "settings" && shown(m));
  const settings = MODULES.find((m) => m.id === "settings")!;
  return (
    <nav
      id="app-nav"
      aria-label="Módulos"
      className={cn(
        "flex w-[232px] shrink-0 flex-col border-r border-line bg-chrome",
        // Phones and narrow windows: a drawer over the content (see AppShell).
        "max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-40 max-md:w-[272px] max-md:shadow-float max-md:transition-transform max-md:duration-200 motion-reduce:transition-none",
        !open && "max-md:-translate-x-full max-md:invisible",
      )}
    >
      <div className="flex h-12 items-center gap-2.5 px-4">
        <BrandLockup size={22} nameClassName="condensed text-[15px]" />
        {BETA && <BetaBadge />}
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Fechar menu" className="-mr-2 ml-auto grid size-10 place-items-center rounded-ctl text-ink-muted hover:bg-hover hover:text-ink md:hidden">
            <X size={18} />
          </button>
        )}
      </div>

      <div className="px-3 pb-2">
        <button
          type="button"
          onClick={onOpenPalette}
          data-tour="search"
          className="flex h-[30px] w-full items-center gap-2 rounded-ctl border border-line bg-canvas/60 px-2 text-[13px] text-ink-faint transition-colors hover:border-line-strong hover:text-ink-muted"
        >
          <Search size={14} />
          <span className="flex-1 truncate text-left whitespace-nowrap">Buscar ou executar</span>
          <Kbd>{`${MOD} K`}</Kbd>
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-3 pt-2">
        {all ? (
          groups.filter(({ items }) => items.length).map(({ g, items }) => (
            <div key={g}>
              <div className="mb-1 px-2 text-[11.5px] font-medium text-ink-faint">{GROUP_LABEL[g]}</div>
              <div className="space-y-px">
                {items.map((m) => (
                  <NavItem key={m.id} m={m} active={route.module === m.id} />
                ))}
              </div>
            </div>
          ))
        ) : (
          <>
            <div className="space-y-px">
              {essentials.map((m) => (
                <NavItem key={m.id} m={m} active={route.module === m.id} />
              ))}
            </div>
            <div>
              <button
                type="button"
                onClick={() => setMoreOpen(!showMore)}
                aria-expanded={showMore}
                data-tour="nav-more"
                className="flex h-7 w-full items-center gap-1.5 rounded-ctl px-2 text-left text-[11.5px] font-medium text-ink-faint hover:text-ink-muted"
              >
                <ChevronDown size={13} className={cn("transition-transform", !showMore && "-rotate-90")} aria-hidden />
                Mais ferramentas
              </button>
              {showMore && (
                <div className="mt-px space-y-px">
                  {extras.map((m) => (
                    <NavItem key={m.id} m={m} active={route.module === m.id} />
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <div className="border-t border-line px-3 py-2">
        <DonateButton />
        <NavItem m={settings} active={route.module === "settings"} />
        <div className="mt-1.5 px-2 pb-1 text-[11.5px] text-ink-faint">
          <TrialChip />
          <UpdateNotice />
          <BackupStatus />
        </div>
      </div>
    </nav>
  );
}
