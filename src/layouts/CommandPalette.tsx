import { useEffect, useRef, useState } from "react";
import { Command } from "cmdk";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, CalendarPlus, Clapperboard, HardDrive, Lightbulb, MessageSquarePlus, Plus, RefreshCw, Timer, Network, UserRound, Compass, Infinity as InfinityIcon } from "lucide-react";
import { FEEDBACK_URL } from "@/app/links";
import { checkForUpdates, updatesManagedByStore } from "@/services/updates";
import { openDialog } from "@/app/actions";
import { MODULES, STATUS_LABEL } from "@/app/modules";
import { qk } from "@/app/queries";
import { navigate } from "@/app/router";
import { tour } from "@/modules/tour/tour";
import { useSession } from "@/app/session-context";
import { ContentStatusGlyph, IdeaStatusGlyph } from "@/components/ui/Glyph";
import { errorMessage, toast } from "@/components/ui/Toast";
import { isAndroidApp, isDesktop, native, openExternal } from "@/services/native";
import { listIdeas } from "@/services/repos/ideas";
import { STAGE_LABEL, searchContent } from "@/services/repos/content";

const itemClass =
  "flex h-9 cursor-default items-center gap-2.5 rounded-[6px] px-2.5 text-[13px] text-ink-muted data-[selected=true]:bg-active data-[selected=true]:text-ink";

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const session = useSession();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const { data: ideas = [] } = useQuery({
    queryKey: [...qk.ideas, "palette"],
    queryFn: () => listIdeas(session, { view: "all" }),
    enabled: open,
  });
  const { data: contents = [] } = useQuery({
    queryKey: [...qk.content, "palette"],
    queryFn: () => searchContent(session, "", 500),
    enabled: open,
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      setSearch("");
      el.showModal();
      // autoFocus fires before the dialog is modal; focus once it is.
      requestAnimationFrame(() => inputRef.current?.focus());
    }
    if (!open && el.open) el.close();
  }, [open]);

  const run = (fn: () => void) => {
    onClose();
    // Let the palette close before another dialog opens.
    setTimeout(fn, 0);
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === ref.current && onClose()}
      aria-label="Paleta de comandos"
      className="mx-auto mt-[14vh] w-[600px] max-w-[calc(100vw-32px)] overflow-hidden rounded-panel border border-line-strong bg-raised p-0 text-ink shadow-float"
    >
      {open && (
        <Command label="Paleta de comandos" loop className="animate-pop">
          <Command.Input
            ref={inputRef}
            value={search}
            onValueChange={setSearch}
            autoFocus
            placeholder="Buscar ideias, conteúdos, módulos e ações…"
            className="h-12 w-full border-b border-line bg-transparent px-4 text-[14px] text-ink outline-none placeholder:text-ink-faint"
          />
          <Command.List className="max-h-[360px] overflow-y-auto p-1.5 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[11.5px] [&_[cmdk-group-heading]]:text-ink-faint">
            <Command.Empty className="px-3 py-6 text-center text-sm text-ink-faint">Nada encontrado.</Command.Empty>
            <Command.Group heading="Ações">
              <Command.Item className={itemClass} onSelect={() => run(() => openDialog("new-idea"))}>
                <Plus size={15} /> Nova ideia
              </Command.Item>
              <Command.Item className={itemClass} onSelect={() => run(() => openDialog("new-content"))}>
                <CalendarPlus size={15} /> Novo conteúdo
              </Command.Item>
              <Command.Item className={itemClass} onSelect={() => run(() => openDialog("quick-create"))}>
                <Clapperboard size={15} /> Criação rápida (vídeo pronto)
              </Command.Item>
              <Command.Item className={itemClass} onSelect={() => run(() => openDialog("log-activity"))}>
                <Activity size={15} /> Registrar atividade
              </Command.Item>
              <Command.Item className={itemClass} onSelect={() => run(() => openDialog("log-session"))}>
                <Timer size={15} /> Registrar sessão de trabalho
              </Command.Item>
              <Command.Item className={itemClass} onSelect={() => run(() => openExternal(FEEDBACK_URL))}>
                <MessageSquarePlus size={15} /> Enviar sugestão
              </Command.Item>
              {isDesktop && !isAndroidApp && !updatesManagedByStore() && (
                <Command.Item
                  className={itemClass}
                  onSelect={() =>
                    run(() => {
                      navigate({ module: "settings", item: "updates" });
                      void checkForUpdates();
                    })
                  }
                >
                  <RefreshCw size={15} /> Procurar atualizações
                </Command.Item>
              )}
              {isDesktop && (
                <Command.Item
                  className={itemClass}
                  onSelect={() =>
                    run(async () => {
                      try {
                        await native.backupCreate();
                        await qc.invalidateQueries({ queryKey: qk.backups });
                        toast.ok("Backup criado");
                      } catch (e) {
                        toast.error(errorMessage(e));
                      }
                    })
                  }
                >
                  <HardDrive size={15} /> Criar backup agora
                </Command.Item>
              )}
            </Command.Group>
            <Command.Group heading="Ir para">
              {MODULES.map((m) => (
                <Command.Item
                  key={m.id}
                  value={`ir ${m.name}`}
                  className={itemClass}
                  onSelect={() => run(() => navigate({ module: m.id }))}
                >
                  <m.icon size={15} strokeWidth={1.75} />
                  <span className="flex-1">{m.name}</span>
                  {m.status !== "available" && <span className="text-xs text-ink-faint">{STATUS_LABEL[m.status]}</span>}
                </Command.Item>
              ))}
              <Command.Item
                value="ir perfil do criador nicho público"
                className={itemClass}
                onSelect={() => run(() => navigate({ module: "settings", item: "profile" }))}
              >
                <UserRound size={15} strokeWidth={1.75} />
                <span className="flex-1">Perfil do criador</span>
              </Command.Item>
              <Command.Item
                value="ir the viral web teia aprender atenção curiosidade formatos intenção"
                className={itemClass}
                onSelect={() => run(() => navigate({ module: "preflight", item: "viral-web" }))}
              >
                <Network size={15} strokeWidth={1.75} />
                <span className="flex-1">The Viral Web</span>
              </Command.Item>
              <Command.Item
                value="tour guiado ajuda tutorial primeiros passos como usar"
                className={itemClass}
                onSelect={() => run(() => tour.start(0))}
              >
                <Compass size={15} strokeWidth={1.75} />
                <span className="flex-1">Fazer o tour guiado</span>
              </Command.Item>
            </Command.Group>
            {search.trim().length > 1 && (
              <Command.Group heading="Ideias sem fim">
                <Command.Item
                  value={`sugerir ideias de conteudo ${search}`}
                  className={itemClass}
                  onSelect={() => run(() => navigate({ module: "suggestions", item: search.trim().slice(0, 80) }))}
                >
                  <InfinityIcon size={15} strokeWidth={1.75} />
                  <span className="flex-1 truncate">Ideias de conteúdo sobre “{search.trim()}”</span>
                </Command.Item>
              </Command.Group>
            )}
            {search.trim().length > 0 && contents.length > 0 && (
              <Command.Group heading="Conteúdos">
                {contents.map((c) => (
                  <Command.Item
                    key={c.id}
                    value={`conteudo ${c.title} ${c.id}`}
                    className={itemClass}
                    onSelect={() => run(() => navigate({ module: "production", item: c.id }))}
                  >
                    <ContentStatusGlyph status={c.status} />
                    <span className="flex-1 truncate">{c.title}</span>
                    <span className="text-xs text-ink-faint">{STAGE_LABEL[c.stage]}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
            {search.trim().length > 0 && ideas.length > 0 && (
              <Command.Group heading="Ideias">
                {ideas.map((i) => (
                  <Command.Item
                    key={i.id}
                    value={`ideia ${i.title} ${i.category} ${i.tags.join(" ")} ${i.id}`}
                    className={itemClass}
                    onSelect={() => run(() => navigate({ module: "ideavault", item: i.id }))}
                  >
                    <IdeaStatusGlyph status={i.status} />
                    <span className="flex-1 truncate">{i.title}</span>
                    {i.category && <span className="text-xs text-ink-faint">{i.category}</span>}
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </Command.List>
          <div className="flex items-center gap-3 border-t border-line px-4 py-2 text-[11.5px] text-ink-faint">
            <Lightbulb size={12} />
            <span>Digite para buscar entre ideias e conteúdos</span>
          </div>
        </Command>
      )}
    </dialog>
  );
}
