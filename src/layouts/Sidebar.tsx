import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { GROUP_LABEL, MODULES, STATUS_LABEL, type ModuleDef } from "@/app/modules";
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
      title={muted ? `${m.name} · ${STATUS_LABEL[m.status]}` : m.name}
      className={cn(
        "group flex h-[30px] w-full items-center gap-2.5 rounded-ctl px-2 text-left text-[13px] transition-colors",
        active ? "bg-active text-ink" : "text-ink-muted hover:bg-hover hover:text-ink",
        muted && !active && "text-ink-faint",
      )}
    >
      <Icon size={15} strokeWidth={1.75} className={cn(active ? "text-tally" : muted ? "text-ink-faint" : "text-ink-muted group-hover:text-ink")} />
      <span className="flex-1 truncate">{m.name}</span>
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

export function Sidebar({ onOpenPalette }: { onOpenPalette: () => void }) {
  const route = useRoute();
  const groups = (["create", "improve", "distribute", "library"] as const).map((g) => ({
    g,
    items: MODULES.filter((m) => m.group === g),
  }));
  const settings = MODULES.find((m) => m.id === "settings")!;
  return (
    <nav aria-label="Módulos" className="flex w-[232px] shrink-0 flex-col border-r border-line bg-chrome">
      <div className="flex h-12 items-center gap-2.5 px-4">
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
          <path d="M4 1.5h7l3.5 3.5v10.5a1 1 0 0 1-1 1h-9.5a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1z" fill="var(--color-ink)" />
          <circle cx="6.6" cy="5.6" r="1.7" fill="var(--color-tally)" />
          <rect x="5" y="9.4" width="7" height="1.3" rx=".65" fill="var(--color-ink-muted)" />
          <rect x="5" y="12" width="5" height="1.3" rx=".65" fill="var(--color-ink-muted)" />
        </svg>
        <span className="condensed text-[15px] font-semibold tracking-[-0.01em]">IMUNIXX</span>
        {BETA && <BetaBadge />}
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
        {groups.map(({ g, items }) => (
          <div key={g}>
            <div className="mb-1 px-2 text-[11.5px] font-medium text-ink-faint">{GROUP_LABEL[g]}</div>
            <div className="space-y-px">
              {items.map((m) => (
                <NavItem key={m.id} m={m} active={route.module === m.id} />
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-line px-3 py-2">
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
