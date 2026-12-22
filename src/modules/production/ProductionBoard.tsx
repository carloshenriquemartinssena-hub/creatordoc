import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus, Search, X } from "lucide-react";
import { openDialog } from "@/app/actions";
import { qk, useInvalidate } from "@/app/queries";
import { navigate, useRoute } from "@/app/router";
import { useSession } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { StageGlyph } from "@/components/ui/Glyph";
import { errorMessage, toast } from "@/components/ui/Toast";
import { hitTest, usePointerDrag } from "@/hooks/usePointerDrag";
import { PageHeader } from "@/layouts/PageHeader";
import { cn } from "@/lib/cn";
import { fmt, localDate } from "@/lib/time";
import {
  STAGE_HINT,
  STAGE_LABEL,
  STAGES,
  listBoard,
  moveContent,
  type ContentItem,
  type Platform,
  type Stage,
} from "@/services/repos/content";
import { ContentCard, DragGhost } from "../content/ContentCard";
import { ContentInspector } from "../content/ContentInspector";
import { PlatformFilter } from "../content/PlatformFilter";

interface Target {
  stage: Stage;
  afterId: string | null;
  beforeId: string | null;
}

/** Where a card would land, from the pointer position. */
function resolveTarget(x: number, y: number, item: ContentItem): Target | null {
  const col = hitTest(x, y, "[data-column]");
  if (!col) return null;
  const stage = col.dataset.column as Stage;
  const cards = [...col.querySelectorAll<HTMLElement>("[data-card-id]")].filter((el) => el.dataset.cardId !== item.id);
  for (let i = 0; i < cards.length; i++) {
    const r = cards[i]!.getBoundingClientRect();
    if (y < r.top + r.height / 2) {
      return { stage, beforeId: cards[i]!.dataset.cardId!, afterId: cards[i - 1]?.dataset.cardId ?? null };
    }
  }
  return { stage, beforeId: null, afterId: cards.at(-1)?.dataset.cardId ?? null };
}

/** Applies a not-yet-confirmed move so the card lands instantly. */
function group(items: ContentItem[], pending: (Target & { id: string }) | null): Record<Stage, ContentItem[]> {
  const out = Object.fromEntries(STAGES.map((s) => [s, [] as ContentItem[]])) as Record<Stage, ContentItem[]>;
  const moving = pending ? items.find((i) => i.id === pending.id) : undefined;
  for (const i of items) if (i !== moving) out[i.stage].push(i);
  if (pending && moving) {
    const col = out[pending.stage];
    const at = pending.beforeId ? col.findIndex((c) => c.id === pending.beforeId) : -1;
    col.splice(at === -1 ? col.length : at, 0, { ...moving, stage: pending.stage });
  }
  return out;
}

export function ProductionBoard() {
  const session = useSession();
  const invalidate = useInvalidate();
  const route = useRoute();
  const selectedId = route.item ?? null;
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [showCancelled, setShowCancelled] = useState(false);
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [pending, setPending] = useState<(Target & { id: string }) | null>(null);
  const refocus = useRef<string | null>(null);
  const today = localDate(session.now());

  const filter = { platform: platform ?? undefined, includeCancelled: showCancelled, search: deferredSearch };
  const board = useQuery({
    queryKey: [...qk.content, "board", filter],
    queryFn: () => listBoard(session, filter),
    placeholderData: keepPreviousData,
  });
  const items = board.data ?? [];
  useEffect(() => setPending(null), [board.data]);
  const columns = useMemo(() => group(items, pending), [items, pending]);

  // Keep keyboard focus on a card that moved to another column.
  useEffect(() => {
    if (!refocus.current) return;
    document.querySelector<HTMLElement>(`[data-card-id="${refocus.current}"]`)?.focus();
    refocus.current = null;
  }, [columns]);

  const move = useCallback(
    async (item: ContentItem, target: Target) => {
      setPending({ ...target, id: item.id });
      try {
        await moveContent(session, item.id, target);
        await invalidate("content", "activities", "stats");
        if (target.stage !== item.stage) {
          toast.ok(target.stage === "published" ? "Conteúdo publicado" : `Movido para ${STAGE_LABEL[target.stage]}`);
        }
      } catch (e) {
        setPending(null);
        toast.error(errorMessage(e));
      }
    },
    [session],
  );

  const { drag, start } = usePointerDrag<ContentItem, Target>({
    resolve: resolveTarget,
    onDrop: (item, target) => {
      const current = columns[item.stage];
      const i = current.findIndex((c) => c.id === item.id);
      const unchanged =
        target.stage === item.stage &&
        (current[i - 1]?.id ?? null) === target.afterId &&
        (current[i + 1]?.id ?? null) === target.beforeId;
      if (!unchanged) void move(item, target);
    },
  });

  const keyMove = useCallback(
    (item: ContentItem, key: "left" | "right" | "up" | "down") => {
      const col = columns[item.stage];
      const i = col.findIndex((c) => c.id === item.id);
      refocus.current = item.id;
      if (key === "left" || key === "right") {
        const si = STAGES.indexOf(item.stage) + (key === "left" ? -1 : 1);
        const stage = STAGES[si];
        if (!stage) return;
        void move(item, { stage, afterId: columns[stage].at(-1)?.id ?? null, beforeId: null });
      } else if (key === "up" && i > 0) {
        void move(item, { stage: item.stage, beforeId: col[i - 1]!.id, afterId: col[i - 2]?.id ?? null });
      } else if (key === "down" && i < col.length - 1) {
        void move(item, { stage: item.stage, afterId: col[i + 1]!.id, beforeId: col[i + 2]?.id ?? null });
      }
    },
    [columns, move],
  );

  const open = useCallback((id: string) => navigate({ module: "production", item: id }), []);
  const searchRef = useRef<HTMLInputElement>(null);

  // "/" focuses the filter, Esc closes the details panel.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable], dialog[open]")) return;
      if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === "Escape" && selectedId) navigate({ module: "production" });
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId]);
  const total = items.length;
  const filtered = !!platform || !!deferredSearch.trim();
  const target = drag?.target ?? null;

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Production Board" meta={board.isSuccess ? fmt.count(total, "conteúdo", "conteúdos") : undefined}>
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-faint" />
          <input
            ref={searchRef}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && (setSearch(""), (e.target as HTMLElement).blur())}
            placeholder="Filtrar cartões"
            aria-label="Filtrar cartões"
            className="h-[30px] w-[200px] max-w-full rounded-ctl border border-line bg-transparent pr-7 pl-8 text-sm outline-none placeholder:text-ink-faint focus:border-line-strong"
          />
          {search && (
            <IconButton label="Limpar filtro" onClick={() => setSearch("")} className="absolute top-1/2 right-0.5 size-[24px] -translate-y-1/2">
              <X size={13} />
            </IconButton>
          )}
        </div>
        <PlatformFilter value={platform} onChange={setPlatform} />
        <button
          type="button"
          aria-pressed={showCancelled}
          onClick={() => setShowCancelled(!showCancelled)}
          className={cn(
            "h-[30px] rounded-ctl border px-2.5 text-xs transition-colors",
            showCancelled ? "border-line-strong bg-active text-ink" : "border-line text-ink-faint hover:text-ink-muted",
          )}
        >
          Cancelados
        </button>
        <Button variant="primary" icon={<Plus size={14} />} shortcut="C" onClick={() => openDialog("new-content")}>
          Novo conteúdo
        </Button>
      </PageHeader>

      <div className="flex min-h-0 flex-1">
        <div data-autoscroll className="flex min-w-0 flex-1 gap-2 overflow-x-auto px-4 pt-3 pb-4">
          {STAGES.map((stage) => {
            const cards = columns[stage];
            const isTarget = target?.stage === stage;
            return (
              <section
                key={stage}
                aria-label={STAGE_LABEL[stage]}
                className={cn(
                  "flex w-[272px] shrink-0 flex-col rounded-panel transition-colors",
                  isTarget ? "bg-lane-target" : "bg-lane",
                )}
              >
                <header className="group flex h-10 shrink-0 items-center gap-2 px-3">
                  <StageGlyph stage={stage} />
                  <h2 className="truncate text-[13px] font-medium" title={STAGE_HINT[stage]}>
                    {STAGE_LABEL[stage]}
                  </h2>
                  <span className="text-xs text-ink-faint tabular">{cards.length}</span>
                  <IconButton
                    label={`Novo conteúdo em ${STAGE_LABEL[stage]}`}
                    onClick={() => openDialog("new-content", { stage })}
                    className="ml-auto opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 focus-visible:opacity-100"
                  >
                    <Plus size={14} />
                  </IconButton>
                </header>
                <div data-column={stage} data-autoscroll className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-2 pb-2">
                  {cards.map((c) => (
                    <div key={c.id} className="relative">
                      {isTarget && target?.beforeId === c.id && <DropLine />}
                      <ContentCard
                        item={c}
                        today={today}
                        selected={c.id === selectedId}
                        dragging={drag?.item.id === c.id}
                        onOpen={open}
                        onPointerDown={start}
                        onKeyMove={keyMove}
                      />
                    </div>
                  ))}
                  {isTarget && target?.beforeId === null && <DropLine end />}
                  {cards.length === 0 && (
                    <div
                      className={cn(
                        "flex min-h-16 items-center justify-center rounded-[8px] border border-dashed px-3 text-center text-xs",
                        drag ? "border-line-strong text-ink-muted" : "border-transparent text-ink-faint",
                      )}
                    >
                      {drag ? "Soltar aqui" : filtered ? "Nada com este filtro" : STAGE_HINT[stage]}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>

        {selectedId && <ContentInspector id={selectedId} origin="production" onClose={() => navigate({ module: "production" })} />}
      </div>

      {board.isSuccess && total === 0 && !filtered && !showCancelled && (
        <div className="pointer-events-none fixed inset-x-0 bottom-10 flex justify-center pl-[232px] max-md:px-4">
          <div className="pointer-events-auto flex items-center gap-4 rounded-panel border border-line-strong bg-raised px-5 py-3 shadow-float max-md:flex-wrap">
            <p className="text-sm text-ink-muted">
              Crie um conteúdo ou transforme uma ideia aprovada do IdeaVault em conteúdo.
            </p>
            <Button size="sm" onClick={() => navigate({ module: "ideavault" })}>
              Abrir IdeaVault
            </Button>
          </div>
        </div>
      )}

      {drag && <DragGhost {...drag} today={today} />}
    </div>
  );
}

function DropLine({ end }: { end?: boolean }) {
  return (
    <div
      aria-hidden
      className={cn("pointer-events-none absolute inset-x-1 z-10 h-[2px] rounded-full bg-tally", end ? "relative -mt-0.5" : "-top-[4px]")}
    />
  );
}
