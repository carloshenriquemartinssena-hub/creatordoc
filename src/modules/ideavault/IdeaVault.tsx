import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus, Search, Star, X } from "lucide-react";
import { openDialog } from "@/app/actions";
import { qk } from "@/app/queries";
import { navigate, useRoute } from "@/app/router";
import { useSession } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { IdeaStatusGlyph } from "@/components/ui/Glyph";
import { Kbd } from "@/components/ui/Kbd";
import { FilterRail } from "@/components/ui/FilterRail";
import { PageHeader } from "@/layouts/PageHeader";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/time";
import {
  IDEA_STATUS_LABEL,
  IDEA_STATUSES,
  getIdea,
  ideaCounts,
  listCategories,
  listIdeas,
  listSeries,
  listTags,
  type Idea,
  type IdeaFilter,
  type IdeaView,
} from "@/services/repos/ideas";
import { IdeaInspector } from "./IdeaInspector";

type Facet = { kind: "category" | "series" | "tag"; value: string; label: string } | null;

function RailItem({
  active,
  onClick,
  icon,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  icon?: React.ReactNode;
  label: string;
  count?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex h-[28px] w-full items-center gap-2 rounded-ctl px-2 text-left text-[13px] transition-colors max-md:w-auto max-md:shrink-0",
        active ? "bg-active text-ink" : "text-ink-muted hover:bg-hover hover:text-ink",
      )}
    >
      {icon}
      <span className="flex-1 truncate">{label}</span>
      {count !== undefined && count > 0 && <span className="text-xs text-ink-faint tabular">{count}</span>}
    </button>
  );
}

function RailHeading({ children }: { children: string }) {
  return <div className="mt-4 mb-1 px-2 text-[11.5px] font-medium text-ink-faint max-md:hidden">{children}</div>;
}

function IdeaRow({ idea, selected, onSelect }: { idea: Idea; selected: boolean; onSelect: () => void }) {
  return (
    <li>
      <button
        type="button"
        data-idea={idea.id}
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "flex h-9 w-full items-center gap-3 border-b border-line/60 px-5 text-left transition-colors",
          selected ? "bg-active" : "hover:bg-hover",
        )}
      >
        <IdeaStatusGlyph status={idea.status} />
        <span className={cn("min-w-0 flex-1 truncate text-sm", idea.status === "archived" ? "text-ink-muted" : "text-ink")}>
          {idea.title}
        </span>
        {idea.tags.slice(0, 2).map((t) => (
          <span key={t} className="hidden shrink-0 rounded-chip bg-active px-1.5 py-px text-[11px] text-ink-muted @min-[760px]:inline">
            {t}
          </span>
        ))}
        {idea.tags.length > 2 && <span className="hidden text-[11px] text-ink-faint @min-[760px]:inline">+{idea.tags.length - 2}</span>}
        {idea.category && (
          <span className="hidden w-24 shrink-0 truncate text-right text-xs text-ink-faint @min-[520px]:block">{idea.category}</span>
        )}
        <Star
          size={12}
          className={cn("shrink-0", idea.isFavorite ? "text-tally" : "text-transparent")}
          fill={idea.isFavorite ? "currentColor" : "none"}
          aria-label={idea.isFavorite ? "Favorita" : undefined}
        />
        <span className="w-[86px] shrink-0 text-right text-xs text-ink-faint tabular">{fmt.relative(idea.updatedAt)}</span>
      </button>
    </li>
  );
}

export function IdeaVault() {
  const session = useSession();
  const route = useRoute();
  const selectedId = route.item ?? null;
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [view, setView] = useState<IdeaView>("all");
  const [facet, setFacet] = useState<Facet>(null);
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);

  const filter: IdeaFilter = {
    view,
    search: deferredSearch,
    category: facet?.kind === "category" ? facet.value : undefined,
    seriesId: facet?.kind === "series" ? facet.value : undefined,
    tag: facet?.kind === "tag" ? facet.value : undefined,
  };

  const ideas = useQuery({
    queryKey: [...qk.ideas, "list", filter],
    queryFn: () => listIdeas(session, filter),
    placeholderData: keepPreviousData,
  });
  const counts = useQuery({ queryKey: [...qk.ideas, "counts"], queryFn: () => ideaCounts(session) });
  const categories = useQuery({ queryKey: [...qk.ideas, "categories"], queryFn: () => listCategories(session) });
  const series = useQuery({ queryKey: [...qk.ideas, "series"], queryFn: () => listSeries(session) });
  const tags = useQuery({ queryKey: [...qk.ideas, "tags"], queryFn: () => listTags(session) });
  const selected = useQuery({
    queryKey: [...qk.ideas, "one", selectedId],
    queryFn: () => getIdea(session, selectedId!),
    enabled: !!selectedId,
  });

  const list = useMemo(() => ideas.data ?? [], [ideas.data]);
  const select = (id: string | null) => navigate({ module: "ideavault", item: id ?? undefined });

  // Keyboard: "/" focuses search, ↑/↓ move through the list, Esc closes details.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      const typing = t.closest("input, textarea, [contenteditable], dialog[open]");
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (typing) return;
      if (e.key === "Escape" && selectedId) select(null);
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && list.length) {
        e.preventDefault();
        const i = list.findIndex((x) => x.id === selectedId);
        const next = e.key === "ArrowDown" ? Math.min(list.length - 1, i + 1) : Math.max(0, i === -1 ? 0 : i - 1);
        const id = list[next]!.id;
        select(id);
        listRef.current?.querySelector<HTMLElement>(`[data-idea="${id}"]`)?.scrollIntoView({ block: "nearest" });
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [list, selectedId]);

  const filtered = view !== "all" || facet || deferredSearch.trim();
  const total = counts.data?.all ?? 0;
  const c = counts.data;

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="IdeaVault" meta={c ? fmt.count(total, "ideia", "ideias") : undefined}>
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-faint" />
          <input
            ref={searchRef}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setSearch("");
                (e.target as HTMLElement).blur();
              }
            }}
            placeholder="Buscar ideias"
            aria-label="Buscar ideias"
            className="h-[30px] w-[260px] max-w-full rounded-ctl border border-line bg-transparent pr-8 pl-8 text-sm outline-none placeholder:text-ink-faint focus:border-line-strong"
          />
          {search ? (
            <IconButton label="Limpar busca" onClick={() => setSearch("")} className="absolute top-1/2 right-0.5 size-[24px] -translate-y-1/2">
              <X size={13} />
            </IconButton>
          ) : (
            <Kbd className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2">/</Kbd>
          )}
        </div>
        <Button variant="primary" icon={<Plus size={14} />} shortcut="N" onClick={() => openDialog("new-idea")}>
          Nova ideia
        </Button>
      </PageHeader>

      <div className="flex min-h-0 flex-1 max-md:flex-col">
        <FilterRail current={facet?.label ?? (view === "all" ? "Todas" : view === "favorites" ? "Favoritas" : view === "converted" ? "Viraram conteúdo" : IDEA_STATUS_LABEL[view as keyof typeof IDEA_STATUS_LABEL])}>
          <RailItem active={view === "all" && !facet} onClick={() => (setView("all"), setFacet(null))} label="Todas" count={c?.all} />
          <RailItem
            active={view === "favorites"}
            onClick={() => setView("favorites")}
            icon={<Star size={13} className="text-ink-faint" />}
            label="Favoritas"
            count={c?.favorites}
          />
          <RailHeading>Status</RailHeading>
          {IDEA_STATUSES.map((s) => (
            <RailItem
              key={s}
              active={view === s}
              onClick={() => setView(s)}
              icon={<IdeaStatusGlyph status={s} size={13} />}
              label={s === "converted" ? "Viraram conteúdo" : IDEA_STATUS_LABEL[s]}
              count={c?.byStatus[s]}
            />
          ))}
          {categories.data && categories.data.length > 0 && (
            <>
              <RailHeading>Categorias</RailHeading>
              {categories.data.map((cat) => (
                <RailItem
                  key={cat.name}
                  active={facet?.kind === "category" && facet.value === cat.name}
                  onClick={() => setFacet(facet?.value === cat.name ? null : { kind: "category", value: cat.name, label: cat.name })}
                  label={cat.name}
                  count={cat.n}
                />
              ))}
            </>
          )}
          {series.data && series.data.length > 0 && (
            <>
              <RailHeading>Séries</RailHeading>
              {series.data.map((s) => (
                <RailItem
                  key={s.id}
                  active={facet?.kind === "series" && facet.value === s.id}
                  onClick={() => setFacet(facet?.value === s.id ? null : { kind: "series", value: s.id, label: s.name })}
                  label={s.name}
                  count={s.ideaCount}
                />
              ))}
            </>
          )}
          {tags.data && tags.data.length > 0 && (
            <>
              <RailHeading>Tags</RailHeading>
              <div className="flex flex-wrap gap-1 px-2">
                {tags.data.slice(0, 24).map((t) => {
                  const on = facet?.kind === "tag" && facet.value === t.name;
                  return (
                    <button
                      key={t.name}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setFacet(on ? null : { kind: "tag", value: t.name, label: `#${t.name}` })}
                      className={cn(
                        "h-[22px] rounded-chip px-1.5 text-[11.5px] transition-colors",
                        on ? "bg-tally-soft text-tally" : "bg-active text-ink-muted hover:text-ink",
                      )}
                    >
                      #{t.name}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </FilterRail>

        <section aria-label="Ideias" className="@container flex min-w-0 flex-1 flex-col">
          {facet && (
            <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-5 text-xs text-ink-muted">
              Filtrando por <span className="text-ink">{facet.label}</span>
              <button type="button" onClick={() => setFacet(null)} className="text-ink-faint hover:text-ink">
                Limpar
              </button>
            </div>
          )}
          {ideas.isSuccess && list.length === 0 ? (
            <div className="flex flex-1 items-center justify-center p-8">
              {total === 0 && !filtered ? (
                <div className="max-w-sm text-center">
                  <h2 className="condensed text-[20px] font-semibold">Nenhuma ideia ainda</h2>
                  <p className="mt-2 text-sm text-ink-muted">Ideias boas somem rápido. Anote agora e organize depois.</p>
                  <Button variant="primary" className="mt-5" shortcut="N" onClick={() => openDialog("new-idea")}>
                    Nova ideia
                  </Button>
                </div>
              ) : (
                <div className="text-center">
                  <p className="text-sm text-ink-muted">Nenhuma ideia corresponde a este filtro.</p>
                  <Button
                    className="mt-4"
                    onClick={() => {
                      setSearch("");
                      setFacet(null);
                      setView("all");
                    }}
                  >
                    Limpar filtros
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <ul ref={listRef} className="flex-1 overflow-y-auto">
              {list.map((idea) => (
                <IdeaRow key={idea.id} idea={idea} selected={idea.id === selectedId} onSelect={() => select(idea.id)} />
              ))}
            </ul>
          )}
        </section>

        {selectedId && selected.data && <IdeaInspector idea={selected.data} onClose={() => select(null)} />}
        {selectedId && selected.isSuccess && !selected.data && (
          <aside className="flex w-[440px] shrink-0 items-center justify-center border-l border-line p-8 text-center text-sm text-ink-muted max-md:hidden">
            Esta ideia não existe mais.
          </aside>
        )}
      </div>
    </div>
  );
}
