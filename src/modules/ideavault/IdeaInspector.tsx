import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Archive, ArchiveRestore, ArrowRight, Columns3, ExternalLink, Link2, Plus, Star, Trash2, X } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useSession } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { AutoTextarea } from "@/components/ui/Field";
import { IdeaStatusGlyph } from "@/components/ui/Glyph";
import { MenuItem, Popover } from "@/components/ui/Popover";
import { TagInput } from "@/components/ui/TagInput";
import { errorMessage, toast } from "@/components/ui/Toast";
import { useAutosave } from "@/hooks/useAutosave";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/time";
import { openExternal } from "@/services/native";
import {
  IDEA_STATUS_LABEL,
  IDEA_STATUSES,
  addReference,
  convertIdeaToContent,
  createSeries,
  deleteIdea,
  listCategories,
  listReferences,
  listSeries,
  listTags,
  removeReference,
  restoreIdea,
  setIdeaTags,
  updateIdea,
  type Idea,
  type IdeaPatch,
} from "@/services/repos/ideas";

function Prop({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-[32px] items-center">
      <div className="w-[92px] shrink-0 text-xs text-ink-faint">{label}</div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

const propButton =
  "flex h-[28px] max-w-full items-center gap-2 rounded-ctl px-2 -ml-2 text-sm text-ink hover:bg-hover transition-colors";

export function IdeaInspector({ idea, onClose }: { idea: Idea; onClose: () => void }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const [seriesDraft, setSeriesDraft] = useState("");
  const [refUrl, setRefUrl] = useState("");
  const [refTitle, setRefTitle] = useState("");

  const refs = useQuery({ queryKey: [...qk.ideas, "refs", idea.id], queryFn: () => listReferences(session, idea.id) });
  const categories = useQuery({ queryKey: [...qk.ideas, "categories"], queryFn: () => listCategories(session) });
  const series = useQuery({ queryKey: [...qk.ideas, "series"], queryFn: () => listSeries(session) });
  const tags = useQuery({ queryKey: [...qk.ideas, "tags"], queryFn: () => listTags(session) });

  async function patch(p: IdeaPatch) {
    try {
      await updateIdea(session, idea.id, p);
      await invalidate("ideas");
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  }

  const title = useAutosave(idea.id, idea.title, (v) => patch({ title: v }));
  const description = useAutosave(idea.id, idea.description, (v) => patch({ description: v }));
  const notes = useAutosave(idea.id, idea.notes, (v) => patch({ notes: v }));
  const category = useAutosave(idea.id, idea.category, (v) => patch({ category: v }));

  async function remove() {
    try {
      await deleteIdea(session, idea.id);
      await invalidate("ideas");
      onClose();
      toast.ok("Ideia excluída", {
        label: "Desfazer",
        run: async () => {
          await restoreIdea(session, idea.id);
          await invalidate("ideas");
          navigate({ module: "ideavault", item: idea.id });
        },
      });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function addRef() {
    try {
      await addReference(session, idea.id, { url: refUrl, title: refTitle });
      setRefUrl("");
      setRefTitle("");
      await invalidate("ideas");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const archived = idea.status === "archived";

  async function convert() {
    try {
      const contentId = await convertIdeaToContent(session, idea.id);
      await invalidate("ideas", "content", "stats");
      toast.ok("Ideia transformada em conteúdo", {
        label: "Abrir",
        run: () => navigate({ module: "production", item: contentId }),
      });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <aside aria-label="Detalhes da ideia" className="flex w-[440px] shrink-0 flex-col border-l border-line bg-canvas max-md:fixed max-md:inset-x-0 max-md:top-12 max-md:bottom-0 max-md:z-20 max-md:w-full max-md:border-l-0">
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-line px-3">
        <span className="pl-1 text-xs text-ink-faint">Modificada {fmt.relative(idea.updatedAt)}</span>
        <div className="ml-auto flex items-center gap-0.5">
          <IconButton
            label={idea.isFavorite ? "Remover dos favoritos" : "Marcar como favorita"}
            onClick={() => void patch({ isFavorite: !idea.isFavorite }).catch(() => {})}
            className={cn(idea.isFavorite && "text-tally hover:text-tally")}
          >
            <Star size={14} fill={idea.isFavorite ? "currentColor" : "none"} />
          </IconButton>
          {idea.status !== "converted" && (
            <IconButton
              label={archived ? "Desarquivar" : "Arquivar"}
              onClick={() =>
                void patch({ status: archived ? "new" : "archived" })
                  .then(() => toast.ok(archived ? "Ideia desarquivada" : "Ideia arquivada"))
                  .catch(() => {})
              }
            >
              {archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
            </IconButton>
          )}
          <IconButton label="Excluir ideia" onClick={() => void remove()} className="hover:text-danger">
            <Trash2 size={14} />
          </IconButton>
          <span className="mx-1 h-4 w-px bg-line" />
          <IconButton label="Fechar" onClick={onClose}>
            <X size={15} />
          </IconButton>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 pt-5 pb-8">
        <AutoTextarea
          aria-label="Título"
          value={title.value}
          minRows={1}
          onChange={(e) => title.onChange(e.target.value.replace(/\n/g, " "))}
          onBlur={() => void title.flush().catch(() => {})}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), (e.target as HTMLElement).blur())}
          className="condensed text-[22px] leading-snug font-semibold tracking-[-0.01em]"
        />

        <div className="mt-4 space-y-0.5">
          <Prop label="Status">
            <Popover
              width={240}
              trigger={({ toggle }) => (
                <button type="button" onClick={toggle} className={propButton}>
                  <IdeaStatusGlyph status={idea.status} />
                  {IDEA_STATUS_LABEL[idea.status]}
                </button>
              )}
            >
              {(close) =>
                IDEA_STATUSES.filter((s) => s !== "converted" || idea.status === "converted").map((s) => (
                  <MenuItem
                    key={s}
                    active={s === idea.status}
                    icon={<IdeaStatusGlyph status={s} />}
                    onSelect={() => {
                      close();
                      if (s !== "converted" && s !== idea.status) void patch({ status: s }).catch(() => {});
                    }}
                  >
                    {IDEA_STATUS_LABEL[s]}
                  </MenuItem>
                ))
              }
            </Popover>
          </Prop>
          <Prop label="Categoria">
            <input
              list="inspector-categories"
              value={category.value}
              onChange={(e) => category.onChange(e.target.value)}
              onBlur={() => void category.flush().catch(() => {})}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLElement).blur()}
              placeholder="Sem categoria"
              className="-ml-2 h-[28px] w-full rounded-ctl bg-transparent px-2 text-sm text-ink outline-none placeholder:text-ink-faint hover:bg-hover focus:bg-hover"
            />
            <datalist id="inspector-categories">
              {categories.data?.map((c) => <option key={c.name} value={c.name} />)}
            </datalist>
          </Prop>
          <Prop label="Série">
            <Popover
              width={260}
              trigger={({ toggle }) => (
                <button type="button" onClick={toggle} className={cn(propButton, !idea.seriesName && "text-ink-faint")}>
                  {idea.seriesName ?? "Nenhuma série"}
                </button>
              )}
            >
              {(close) => (
                <div>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!seriesDraft.trim()) return;
                      try {
                        const id = await createSeries(session, seriesDraft);
                        await patch({ seriesId: id });
                        setSeriesDraft("");
                        close();
                      } catch (err) {
                        toast.error(errorMessage(err));
                      }
                    }}
                  >
                    <input
                      data-autofocus
                      value={seriesDraft}
                      onChange={(e) => setSeriesDraft(e.target.value)}
                      placeholder="Buscar ou criar série"
                      className="mb-1 h-[30px] w-full rounded-[6px] bg-canvas px-2 text-sm outline-none placeholder:text-ink-faint"
                    />
                  </form>
                  {series.data
                    ?.filter((s) => s.name.toLocaleLowerCase().includes(seriesDraft.trim().toLocaleLowerCase()))
                    .map((s) => (
                      <MenuItem
                        key={s.id}
                        active={s.id === idea.seriesId}
                        hint={<span className="text-xs text-ink-faint tabular">{s.ideaCount}</span>}
                        onSelect={() => {
                          close();
                          void patch({ seriesId: s.id }).catch(() => {});
                        }}
                      >
                        {s.name}
                      </MenuItem>
                    ))}
                  {seriesDraft.trim() &&
                    !series.data?.some((s) => s.name.toLocaleLowerCase() === seriesDraft.trim().toLocaleLowerCase()) && (
                      <p className="px-2 py-1.5 text-xs text-ink-faint">Enter cria a série “{seriesDraft.trim()}”</p>
                    )}
                  {idea.seriesId && (
                    <MenuItem
                      onSelect={() => {
                        close();
                        void patch({ seriesId: null }).catch(() => {});
                      }}
                    >
                      Remover da série
                    </MenuItem>
                  )}
                </div>
              )}
            </Popover>
          </Prop>
          <Prop label="Tags">
            <TagInput
              key={idea.id}
              value={idea.tags}
              suggestions={tags.data?.map((t) => t.name)}
              onChange={async (next) => {
                try {
                  await setIdeaTags(session, idea.id, next);
                  await invalidate("ideas");
                } catch (e) {
                  toast.error(errorMessage(e));
                }
              }}
            />
          </Prop>
        </div>

        <div className="mt-4">
          {idea.contentItemId ? (
            <Button size="sm" icon={<Columns3 size={13} />} onClick={() => navigate({ module: "production", item: idea.contentItemId! })}>
              Abrir conteúdo no Production Board
            </Button>
          ) : (
            !archived && (
              <Button size="sm" icon={<ArrowRight size={13} />} onClick={() => void convert()}>
                Transformar em conteúdo
              </Button>
            )
          )}
        </div>

        <div className="mt-5 border-t border-line pt-5">
          <AutoTextarea
            aria-label="Descrição"
            value={description.value}
            onChange={(e) => description.onChange(e.target.value)}
            onBlur={() => void description.flush().catch(() => {})}
            placeholder="Descreva a ideia: o ângulo, o gancho, para quem é."
            minRows={3}
          />
        </div>

        <section className="mt-6" aria-labelledby="notes-h">
          <h3 id="notes-h" className="mb-1.5 text-xs text-ink-faint">
            Anotações
          </h3>
          <AutoTextarea
            aria-labelledby="notes-h"
            value={notes.value}
            onChange={(e) => notes.onChange(e.target.value)}
            onBlur={() => void notes.flush().catch(() => {})}
            placeholder="Roteiro inicial, falas, observações…"
            minRows={3}
            className="text-ink-muted focus:text-ink"
          />
        </section>

        <section className="mt-6" aria-labelledby="refs-h">
          <h3 id="refs-h" className="mb-1.5 text-xs text-ink-faint">
            Referências
          </h3>
          <ul className="space-y-px">
            {refs.data?.map((r) => (
              <li key={r.id} className="group flex h-8 items-center gap-2 rounded-ctl px-2 -mx-2 hover:bg-hover">
                <Link2 size={13} className="shrink-0 text-ink-faint" />
                {r.url ? (
                  <button
                    type="button"
                    onClick={() => openExternal(r.url)}
                    title={r.url}
                    className="flex min-w-0 items-center gap-1.5 text-left text-sm text-ink hover:underline"
                  >
                    <span className="truncate">{r.title || r.url.replace(/^https?:\/\//, "")}</span>
                    <ExternalLink size={11} className="shrink-0 text-ink-faint" />
                  </button>
                ) : (
                  <span className="truncate text-sm">{r.title || r.note}</span>
                )}
                <IconButton
                  label="Remover referência"
                  className="ml-auto opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 focus-visible:opacity-100"
                  onClick={async () => {
                    await removeReference(session, idea.id, r.id);
                    await invalidate("ideas");
                  }}
                >
                  <X size={13} />
                </IconButton>
              </li>
            ))}
          </ul>
          <form
            className="mt-1 flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void addRef();
            }}
          >
            <input
              value={refUrl}
              onChange={(e) => setRefUrl(e.target.value)}
              placeholder="Colar link"
              aria-label="Link da referência"
              className="h-[28px] min-w-0 flex-[3] rounded-ctl border border-line bg-transparent px-2 text-sm outline-none placeholder:text-ink-faint focus:border-line-strong"
            />
            <input
              value={refTitle}
              onChange={(e) => setRefTitle(e.target.value)}
              placeholder="Título (opcional)"
              aria-label="Título da referência"
              className="h-[28px] min-w-0 flex-[2] rounded-ctl border border-line bg-transparent px-2 text-sm outline-none placeholder:text-ink-faint focus:border-line-strong"
            />
            <Button type="submit" size="sm" icon={<Plus size={13} />} disabled={!refUrl.trim() && !refTitle.trim()}>
              Adicionar
            </Button>
          </form>
        </section>

        <p className="mt-8 text-xs text-ink-faint">
          Criada em {fmt.dateTime(idea.createdAt)} · modificada em {fmt.dateTime(idea.updatedAt)}
        </p>
      </div>
    </aside>
  );
}
