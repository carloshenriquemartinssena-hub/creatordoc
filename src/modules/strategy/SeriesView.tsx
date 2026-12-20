import { useDeferredValue, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowLeft, ArrowUp, ListPlus, Pencil, Plus, Trash2 } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useSession } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { IdeaStatusGlyph, PlatformMark, StageGlyph } from "@/components/ui/Glyph";
import { MenuItem, Popover } from "@/components/ui/Popover";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { zonedDate } from "@/lib/zoned";
import { calendarDate, formatLabel, listBoard, STAGE_LABEL, type ContentItem } from "@/services/repos/content";
import { convertIdeaToContent, IDEA_STATUS_LABEL } from "@/services/repos/ideas";
import {
  addEpisode,
  attachEpisode,
  deleteSeries,
  getSeries,
  moveEpisode,
  orderByDate,
  reorderEpisodes,
  restoreSeries,
  SERIES_STATUS_LABEL,
  SERIES_STATUSES,
  seriesNotes,
  updateSeriesPlan,
  type SeriesDetail,
  type SeriesNote,
} from "@/services/repos/series";
import { ContentInspector } from "../content/ContentInspector";
import { SeriesDialog } from "./SeriesDialog";
import { SeriesStatusGlyph } from "./SeriesList";

const dayLabel = (day: string) => {
  const [y, m, d] = day.split("-");
  return `${d}/${m}/${(y ?? "").slice(2)}`;
};

function useWrite() {
  const invalidate = useInvalidate();
  return async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      await invalidate("strategy", "content", "ideas", "activities", "stats");
      if (ok) toast.ok(ok);
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    }
  };
}

export function SeriesView({ id }: { id: string }) {
  const session = useSession();
  const detail = useQuery({ queryKey: [...qk.strategy, "series", id], queryFn: () => getSeries(session, id), staleTime: 0 });
  const [selected, setSelected] = useState<string | null>(null);

  if (detail.isLoading) return null;
  if (!detail.data) {
    return (
      <div className="px-8 py-12 text-sm text-ink-muted">
        Esta série não existe mais.{" "}
        <Button size="sm" className="ml-2" onClick={() => navigate({ module: "strategy" })}>
          Voltar às séries
        </Button>
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1">
      <Body detail={detail.data} selected={selected} onSelect={setSelected} />
      {selected && <ContentInspector id={selected} origin="strategy" onClose={() => setSelected(null)} />}
    </div>
  );
}

function Body({ detail, selected, onSelect }: { detail: SeriesDetail; selected: string | null; onSelect: (id: string | null) => void }) {
  const session = useSession();
  const write = useWrite();
  const { plan } = detail;
  const [editing, setEditing] = useState(false);
  const addRef = useRef<HTMLInputElement>(null);
  const ideasRef = useRef<HTMLElement>(null);
  const tz = session.tz();
  const today = zonedDate(session.now(), tz);
  const notes = seriesNotes(detail, today, tz);

  async function remove() {
    if (!(await write(() => deleteSeries(session, plan.id)))) return;
    navigate({ module: "strategy" });
    toast.ok("Série excluída. Os episódios continuam no Production Board.", {
      label: "Desfazer",
      run: () => void write(() => restoreSeries(session, plan.id)).then((ok) => ok && navigate({ module: "strategy", item: `series:${plan.id}` })),
    });
  }

  function act(note: SeriesNote) {
    switch (note.action) {
      case "schedule": {
        const next = detail.episodes.find((e) => e.status !== "cancelled" && e.stage !== "published" && (!e.schedule || e.schedule.date < today));
        if (next) onSelect(next.id);
        break;
      }
      case "add_episode":
        addRef.current?.focus();
        break;
      case "convert_idea":
        ideasRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        break;
      case "sort_by_date":
        void write(() => reorderEpisodes(session, plan.id, orderByDate(detail, tz)), "Episódios em ordem de data");
        break;
      case "resume":
        void write(() => updateSeriesPlan(session, plan.id, { status: "active" }), "Série ativa de novo");
        break;
    }
  }

  const actionLabel: Record<NonNullable<SeriesNote["action"]>, string> = {
    schedule: "Abrir o episódio para agendar",
    add_episode: "Adicionar episódio",
    convert_idea: "Ver as ideias",
    sort_by_date: "Ordenar pelas datas",
    resume: "Reativar a série",
  };

  return (
    <div className="min-w-0 flex-1 overflow-y-auto">
      <header className="sticky top-0 z-10 flex h-12 items-center gap-2 border-b border-line bg-canvas px-4 max-md:h-auto max-md:flex-wrap max-md:gap-y-1.5 max-md:py-2">
        <IconButton label="Voltar às séries" onClick={() => navigate({ module: "strategy" })}>
          <ArrowLeft size={15} />
        </IconButton>
        <SeriesStatusGlyph status={plan.status} />
        <h1 className="condensed min-w-0 truncate text-[17px] font-semibold max-md:basis-[calc(100%-76px)] max-md:grow">{plan.name}</h1>
        {plan.platform && (
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-ink-muted">
            <PlatformMark platform={plan.platform} />
            {plan.format ? formatLabel(plan.platform, plan.format) : ""}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          <Popover
            align="end"
            width={180}
            trigger={({ toggle }) => (
              <Button size="sm" variant="ghost" onClick={toggle}>
                {SERIES_STATUS_LABEL[plan.status]}
              </Button>
            )}
          >
            {(close) => (
              <div>
                {SERIES_STATUSES.map((st) => (
                  <MenuItem
                    key={st}
                    active={st === plan.status}
                    icon={<SeriesStatusGlyph status={st} />}
                    onSelect={() => {
                      close();
                      if (st !== plan.status) void write(() => updateSeriesPlan(session, plan.id, { status: st }));
                    }}
                  >
                    {SERIES_STATUS_LABEL[st]}
                  </MenuItem>
                ))}
              </div>
            )}
          </Popover>
          <Button size="sm" icon={<Pencil size={13} />} onClick={() => setEditing(true)}>
            Plano
          </Button>
          <IconButton label="Excluir série" onClick={() => void remove()} className="hover:text-danger">
            <Trash2 size={14} />
          </IconButton>
        </div>
      </header>

      <div className="max-w-[860px] space-y-8 px-6 py-5">
        <PlanSummary detail={detail} onEdit={() => setEditing(true)} />

        {notes.length > 0 && (
          <section aria-labelledby="series-notes">
            <h2 id="series-notes" className="mb-2 text-sm font-semibold">
              Continuidade
            </h2>
            <ul className="space-y-2">
              {notes.map((n) => (
                <li key={n.kind} className="border-l-2 border-tally/60 pl-3">
                  <p className="text-sm">{n.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{n.evidence}</p>
                  {n.action && (
                    <button type="button" onClick={() => act(n)} className="mt-1 text-xs text-tally hover:underline">
                      {actionLabel[n.action]}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        <Episodes detail={detail} selected={selected} onSelect={onSelect} addRef={addRef} today={today} />

        <section ref={ideasRef} aria-labelledby="series-ideas" className="scroll-mt-16">
          <h2 id="series-ideas" className="mb-1 text-sm font-semibold">
            Ideias da série <span className="font-normal text-ink-faint">{detail.ideas.length || ""}</span>
          </h2>
          <p className="mb-2 text-xs text-ink-faint">Ideias do IdeaVault marcadas com esta série. Viram episódio só quando você pedir.</p>
          {detail.ideas.length === 0 ? (
            <p className="text-sm text-ink-muted">Nenhuma ideia guardada para esta série. No IdeaVault, escolha a série no detalhe da ideia.</p>
          ) : (
            <ul className="space-y-px">
              {detail.ideas.map((i) => (
                <li key={i.id} className="grid h-9 grid-cols-[18px_minmax(0,1fr)_auto_auto] items-center gap-3 rounded-ctl px-2 text-sm hover:bg-hover max-md:h-auto max-md:grid-cols-[18px_minmax(0,1fr)_auto] max-md:py-1.5">
                  <IdeaStatusGlyph status={i.status} />
                  <button type="button" className="truncate text-left hover:underline" onClick={() => navigate({ module: "ideavault", item: i.id })}>
                    {i.title}
                  </button>
                  <span className="text-xs text-ink-faint max-md:hidden">{IDEA_STATUS_LABEL[i.status]}</span>
                  <Button
                    size="sm"
                    onClick={() =>
                      void write(async () => {
                        const id = await convertIdeaToContent(session, i.id);
                        onSelect(id);
                      }, "Ideia virou episódio")
                    }
                  >
                    Virar episódio
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <SeriesDialog open={editing} onClose={() => setEditing(false)} plan={plan} />
    </div>
  );
}

function PlanSummary({ detail, onEdit }: { detail: SeriesDetail; onEdit: () => void }) {
  const { plan } = detail;
  const rows: [string, string][] = [
    ["Objetivo", plan.objective],
    ["Público", plan.audience],
    ["Cadência", plan.cadenceDays ? `a cada ${plan.cadenceDays === 1 ? "dia" : `${plan.cadenceDays} dias`}` : ""],
    ["Notas", plan.description],
  ];
  const filled = rows.filter(([, v]) => v);
  if (!filled.length) {
    return (
      <p className="text-sm text-ink-muted">
        A série ainda não tem plano.{" "}
        <button type="button" className="text-tally hover:underline" onClick={onEdit}>
          Defina objetivo, público e cadência
        </button>{" "}
        para acompanhar a continuidade.
      </p>
    );
  }
  return (
    <dl className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
      {filled.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-ink-muted">{k}</dt>
          <dd className="whitespace-pre-wrap">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Episodes({
  detail,
  selected,
  onSelect,
  addRef,
  today,
}: {
  detail: SeriesDetail;
  selected: string | null;
  onSelect: (id: string | null) => void;
  addRef: React.RefObject<HTMLInputElement | null>;
  today: string;
}) {
  const session = useSession();
  const write = useWrite();
  const [title, setTitle] = useState("");
  const tz = session.tz();
  const { plan, episodes } = detail;
  const published = episodes.filter((e) => e.stage === "published").length;

  async function add() {
    if (!title.trim()) return;
    if (await write(() => addEpisode(session, plan.id, title), "Episódio adicionado ao Backlog")) setTitle("");
  }

  const dateOf = (e: ContentItem) => (e.publishedAt != null ? zonedDate(e.publishedAt, tz) : calendarDate(e));

  return (
    <section aria-labelledby="series-episodes">
      <div className="mb-2 flex items-baseline gap-2">
        <h2 id="series-episodes" className="text-sm font-semibold">
          Episódios
        </h2>
        <span className="text-xs text-ink-faint">
          {episodes.length ? `${published} de ${episodes.length} publicados` : "nenhum ainda"}
        </span>
        <div className="ml-auto">
          <AttachPicker seriesId={plan.id} />
        </div>
      </div>
      {episodes.length > 0 && (
        <ol className="space-y-px">
          {episodes.map((e, i) => {
            const day = dateOf(e);
            const late = !!day && e.stage !== "published" && day < today;
            return (
              <li
                key={e.id}
                className={cn(
                  "group grid h-9 grid-cols-[24px_18px_minmax(0,1fr)_auto_80px_auto] items-center gap-3 rounded-ctl px-2 text-sm hover:bg-hover max-md:grid-cols-[18px_18px_minmax(0,1fr)_64px_auto] max-md:gap-2",
                  selected === e.id && "bg-active",
                  e.status === "cancelled" && "text-ink-faint",
                )}
              >
                <span className="text-right text-xs text-ink-faint tabular">{i + 1}</span>
                <StageGlyph stage={e.stage} />
                <button type="button" onClick={() => onSelect(e.id)} className={cn("truncate text-left", e.status === "cancelled" && "line-through")}>
                  {e.title}
                </button>
                <span className="text-xs text-ink-faint max-md:hidden">{e.status === "cancelled" ? "Cancelado" : STAGE_LABEL[e.stage]}</span>
                <span className={cn("text-right text-xs tabular", late ? "text-danger" : "text-ink-muted")}>
                  {day ? dayLabel(day) : "sem data"}
                </span>
                <span className="flex opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
                  <IconButton label={`Subir “${e.title}”`} disabled={i === 0} onClick={() => void write(() => moveEpisode(session, e.id, -1))}>
                    <ArrowUp size={13} />
                  </IconButton>
                  <IconButton
                    label={`Descer “${e.title}”`}
                    disabled={i === episodes.length - 1}
                    onClick={() => void write(() => moveEpisode(session, e.id, 1))}
                  >
                    <ArrowDown size={13} />
                  </IconButton>
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <form
        className="mt-2 flex items-center gap-2 px-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <Plus size={14} className="text-ink-faint" />
        <input
          ref={addRef}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
          aria-label="Título do novo episódio"
          placeholder={`Novo episódio ${episodes.length + 1}`}
          className="h-8 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-faint"
        />
        {title.trim() && (
          <Button size="sm" type="submit">
            Adicionar
          </Button>
        )}
      </form>
    </section>
  );
}

/** Brings an existing card into the series. */
function AttachPicker({ seriesId }: { seriesId: string }) {
  const session = useSession();
  const write = useWrite();
  const [term, setTerm] = useState("");
  const search = useDeferredValue(term);
  return (
    <Popover
      align="end"
      width={320}
      trigger={({ toggle }) => (
        <Button size="sm" variant="ghost" icon={<ListPlus size={13} />} onClick={toggle}>
          Trazer conteúdo
        </Button>
      )}
    >
      {(close) => <AttachList seriesId={seriesId} term={term} search={search} setTerm={setTerm} onPick={(id) => {
        close();
        void write(() => attachEpisode(session, seriesId, id), "Conteúdo adicionado à série");
      }} />}
    </Popover>
  );
}

function AttachList({
  seriesId,
  term,
  search,
  setTerm,
  onPick,
}: {
  seriesId: string;
  term: string;
  search: string;
  setTerm: (v: string) => void;
  onPick: (id: string) => void;
}) {
  const session = useSession();
  const list = useQuery({ queryKey: [...qk.content, "board", "attach", search], queryFn: () => listBoard(session, { search }) });
  const options = (list.data ?? []).filter((c) => c.seriesId !== seriesId).slice(0, 12);
  return (
    <div>
      <input
        data-autofocus
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        placeholder="Buscar conteúdo"
        className="mb-1 h-[30px] w-full rounded-[6px] bg-canvas px-2 text-sm outline-none placeholder:text-ink-faint"
      />
      {options.length === 0 ? (
        <p className="px-2 py-1.5 text-xs text-ink-faint">Nenhum conteúdo fora desta série.</p>
      ) : (
        options.map((c) => (
          <MenuItem key={c.id} icon={<StageGlyph stage={c.stage} />} hint={c.seriesName ? <span className="text-xs text-ink-faint">{c.seriesName}</span> : undefined} onSelect={() => onPick(c.id)}>
            {c.title}
          </MenuItem>
        ))
      )}
    </div>
  );
}
