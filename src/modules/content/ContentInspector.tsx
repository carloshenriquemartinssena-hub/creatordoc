import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarDays,
  Columns3,
  ExternalLink,
  FileWarning,
  FolderOpen,
  Lightbulb,
  Link2,
  Paperclip,
  Plus,
  ScanSearch,
  Trash2,
  X,
} from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useSession } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { AutoTextarea } from "@/components/ui/Field";
import { errorMessage, toast } from "@/components/ui/Toast";
import { useAutosave } from "@/hooks/useAutosave";
import { ContentAssetsProp } from "@/modules/assets/ContentAssetsProp";
import { SaveAsTemplate } from "@/modules/templates/SaveAsTemplate";
import { cn } from "@/lib/cn";
import { fmt, localDate } from "@/lib/time";
import { formatDuration, parseDurationInput } from "@/lib/parse";
import { isPhoneFile } from "@/lib/files";
import { isAndroidApp, isDesktop, native, openExternal } from "@/services/native";
import {
  deleteContent,
  getContent,
  isOverdue,
  listHistory,
  listTasks,
  moveContent,
  removeTask,
  renameTask,
  restoreContent,
  scheduleContent,
  setContentStatus,
  setPlatforms,
  setPublishedDate,
  setTaskDone,
  addTask,
  updateContent,
  type ContentItem,
  type ContentPatch,
} from "@/services/repos/content";
import { ARM_LABEL, experimentsFor } from "@/services/repos/experiments";
import { addReference, listReferences, removeReference } from "@/services/repos/ideas";
import { DateField, TimeField } from "./fields";
import {
  PlatformPicker,
  PriorityPicker,
  Prop,
  SeriesPicker,
  StagePicker,
  StatusPicker,
  compactHistory,
  describeHistory,
  fileName,
} from "./pickers";

type Origin = "production" | "calendar" | "strategy";

/** Wraps a write: error toast, then refresh every view the change can affect. */
function useWrite() {
  const invalidate = useInvalidate();
  return async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      await invalidate("content", "activities", "stats", "ideas");
      if (ok) toast.ok(ok);
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    }
  };
}

export function ContentInspector({ id, origin, onClose }: { id: string; origin: Origin; onClose: () => void }) {
  const session = useSession();
  const item = useQuery({ queryKey: [...qk.content, "one", id], queryFn: () => getContent(session, id) });

  if (item.isSuccess && !item.data) {
    return (
      <aside className="flex w-[440px] shrink-0 flex-col items-center justify-center gap-3 border-l border-line p-8 text-center text-sm text-ink-muted max-md:hidden">
        Este conteúdo não existe mais.
        <Button size="sm" onClick={onClose}>
          Fechar
        </Button>
      </aside>
    );
  }
  if (!item.data) return <aside className="w-[440px] shrink-0 border-l border-line max-md:hidden" />;
  return <Inspector key={id} item={item.data} origin={origin} onClose={onClose} />;
}

function Inspector({ item, origin, onClose }: { item: ContentItem; origin: Origin; onClose: () => void }) {
  const session = useSession();
  const write = useWrite();
  const [titleDraft, setTitleDraft] = useState(item.title);
  useEffect(() => setTitleDraft(item.title), [item.title]);

  const patch = (p: ContentPatch) => write(() => updateContent(session, item.id, p));
  const description = useAutosave(item.id, item.description, async (v) => {
    if (!(await patch({ description: v }))) throw new Error("not saved");
  });
  const notes = useAutosave(item.id, item.notes, async (v) => {
    if (!(await patch({ notes: v }))) throw new Error("not saved");
  });
  const script = useAutosave(item.id, item.script, async (v) => {
    if (!(await patch({ script: v }))) throw new Error("not saved");
  });

  const commitTitle = async () => {
    if (titleDraft.trim() === item.title) return;
    if (!(await patch({ title: titleDraft }))) setTitleDraft(item.title);
  };

  async function remove() {
    if (!(await write(() => deleteContent(session, item.id)))) return;
    onClose();
    toast.ok("Conteúdo excluído", {
      label: "Desfazer",
      run: () =>
        void write(() => restoreContent(session, item.id)).then(() =>
          navigate({ module: origin === "strategy" ? "production" : origin, item: item.id }),
        ),
    });
  }

  const today = localDate(session.now());
  const published = item.stage === "published";
  const overdue = isOverdue(item, today);

  return (
    <aside aria-label="Detalhes do conteúdo" className="flex w-[440px] shrink-0 flex-col border-l border-line bg-canvas max-md:fixed max-md:inset-x-0 max-md:top-12 max-md:bottom-0 max-md:z-20 max-md:w-full max-md:border-l-0">
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-line px-3">
        <span className="truncate pl-1 text-xs text-ink-faint">Modificado {fmt.relative(item.updatedAt, session.now())}</span>
        <div className="ml-auto flex items-center gap-0.5">
          {origin === "calendar" ? (
            <IconButton label="Ver no Production Board" onClick={() => navigate({ module: "production", item: item.id })}>
              <Columns3 size={14} />
            </IconButton>
          ) : (
            <IconButton label="Ver no calendário" onClick={() => navigate({ module: "calendar", item: item.id })}>
              <CalendarDays size={14} />
            </IconButton>
          )}
          <IconButton label="Revisar no Creator Preflight" onClick={() => navigate({ module: "preflight", item: `content:${item.id}` })}>
            <ScanSearch size={14} />
          </IconButton>
          <SaveAsTemplate contentId={item.id} title={item.title} />
          <IconButton label="Excluir conteúdo" onClick={() => void remove()} className="hover:text-danger">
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
          value={titleDraft}
          minRows={1}
          onChange={(e) => setTitleDraft(e.target.value.replace(/\n/g, " "))}
          onBlur={() => void commitTitle()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              (e.target as HTMLElement).blur();
            }
            if (e.key === "Escape") {
              e.stopPropagation();
              setTitleDraft(item.title);
            }
          }}
          className={cn(
            "condensed text-[22px] leading-snug font-semibold tracking-[-0.01em]",
            item.status === "cancelled" && "text-ink-muted line-through decoration-ink-faint",
          )}
        />

        <div className="mt-4 space-y-0.5">
          <Prop label="Etapa">
            <StagePicker value={item.stage} onChange={(stage) => void write(() => moveContent(session, item.id, { stage }))} />
          </Prop>
          <Prop label="Status">
            <StatusPicker value={item.status} onChange={(st) => void write(() => setContentStatus(session, item.id, st))} />
          </Prop>
          <Prop label="Prioridade">
            <PriorityPicker value={item.priority} onChange={(priority) => void patch({ priority })} />
          </Prop>
          <Prop label="Plataformas">
            <PlatformPicker value={item.platforms} onChange={(list) => void write(() => setPlatforms(session, item.id, list))} />
          </Prop>
          {published ? (
            <Prop label="Publicado em">
              <DateField
                label="Data de publicação"
                value={item.publishedAt == null ? null : localDate(item.publishedAt)}
                max={today}
                onCommit={(d) => d && void write(() => setPublishedDate(session, item.id, d))}
                className="-ml-2"
              />
            </Prop>
          ) : (
            <Prop label="Data">
              <DateField
                label="Data de publicação planejada"
                value={item.schedule?.date ?? null}
                onCommit={(d) =>
                  void write(() =>
                    scheduleContent(session, item.id, d ? { date: d, minutes: item.schedule?.minutes ?? null } : null),
                  )
                }
                className="-ml-2"
              />
              {item.schedule && (
                <TimeField
                  label="Horário"
                  value={item.schedule.minutes}
                  onCommit={(m) => void write(() => scheduleContent(session, item.id, { date: item.schedule!.date, minutes: m }))}
                />
              )}
              {item.schedule?.minutes == null && item.schedule && <span className="text-xs text-ink-faint">dia inteiro</span>}
            </Prop>
          )}
          <Prop label="Prazo">
            <DateField label="Prazo" value={item.due} onCommit={(due) => void patch({ due })} className="-ml-2" />
            {overdue && <span className="text-xs text-danger">atrasado</span>}
          </Prop>
          <Prop label="Duração">
            <DurationProp value={item.durationSeconds} onCommit={(durationSeconds) => void patch({ durationSeconds })} />
          </Prop>
          <Prop label="Preflight">
            <button
              type="button"
              onClick={() => navigate({ module: "preflight", item: `content:${item.id}` })}
              className="-ml-2 flex h-[28px] items-center gap-2 rounded-ctl px-2 text-sm text-ink-muted hover:bg-hover hover:text-ink"
            >
              {item.preflightApprovedAt ? (
                <>
                  <span className="size-1.5 rounded-full bg-tally" aria-hidden />
                  Aprovado em {fmt.dateShort(item.preflightApprovedAt)}
                  {item.updatedAt > item.preflightApprovedAt && <span className="text-xs text-ink-faint">· editado depois</span>}
                </>
              ) : (
                "Revisar antes de publicar"
              )}
            </button>
          </Prop>
          <Prop label="Série">
            <SeriesPicker value={item.seriesId} name={item.seriesName} onChange={(seriesId) => void patch({ seriesId })} />
          </Prop>
          <Prop label="Arquivo">
            <FileProp item={item} onChange={(filePath) => void patch({ filePath })} />
          </Prop>
          <ContentAssetsProp contentId={item.id} />
          <ExperimentsProp contentId={item.id} />
          {item.ideaId && (
            <Prop label="Origem">
              <button
                type="button"
                onClick={() => navigate({ module: "ideavault", item: item.ideaId! })}
                className="-ml-2 flex h-[28px] items-center gap-2 rounded-ctl px-2 text-sm text-ink-muted hover:bg-hover hover:text-ink"
              >
                <Lightbulb size={13} /> Abrir ideia no IdeaVault
              </button>
            </Prop>
          )}
        </div>

        <div className="mt-6 border-t border-line pt-5">
          <AutoTextarea
            aria-label="Descrição"
            value={description.value}
            onChange={(e) => description.onChange(e.target.value)}
            onBlur={() => void description.flush().catch(() => {})}
            placeholder="Do que se trata, para quem é, qual a chamada."
            minRows={3}
          />
        </div>

        <section className="mt-6" aria-labelledby="c-script-h">
          <h3 id="c-script-h" className="mb-1.5 text-xs text-ink-faint">
            Roteiro
          </h3>
          <AutoTextarea
            aria-labelledby="c-script-h"
            value={script.value}
            onChange={(e) => script.onChange(e.target.value)}
            onBlur={() => void script.flush().catch(() => {})}
            placeholder="O texto falado ou a sequência de cenas. O Creator Preflight lê daqui o gancho e a estrutura."
            minRows={3}
          />
        </section>

        <Subtasks contentId={item.id} />

        <section className="mt-6" aria-labelledby="c-notes-h">
          <h3 id="c-notes-h" className="mb-1.5 text-xs text-ink-faint">
            Anotações
          </h3>
          <AutoTextarea
            aria-labelledby="c-notes-h"
            value={notes.value}
            onChange={(e) => notes.onChange(e.target.value)}
            onBlur={() => void notes.flush().catch(() => {})}
            placeholder="Falas soltas, legenda, observações…"
            minRows={3}
            className="text-ink-muted focus:text-ink"
          />
        </section>

        <References contentId={item.id} />
        <History contentId={item.id} />

        <p className="mt-8 text-xs text-ink-faint">
          Criado em {fmt.dateTime(item.createdAt)} · modificado em {fmt.dateTime(item.updatedAt)}
        </p>
      </div>
    </aside>
  );
}

export function DurationProp({ value, onCommit }: { value: number | null; onCommit: (v: number | null) => void }) {
  const shown = value == null ? "" : formatDuration(value);
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);
  const commit = () => {
    const text = draft.trim();
    if (!text) {
      if (value != null) onCommit(null);
      return;
    }
    const secs = parseDurationInput(text);
    if (secs == null || secs > 86_400) {
      toast.error("Não entendi a duração. Use, por exemplo, 45s, 1:30 ou 12 min.");
      setDraft(shown);
      return;
    }
    if (secs !== value) onCommit(secs);
    else setDraft(shown);
  };
  return (
    <input
      aria-label="Duração"
      value={draft}
      placeholder="Ex.: 45s, 1:30, 12 min"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") setDraft(shown);
      }}
      className="-ml-2 h-[28px] w-40 rounded-ctl bg-transparent px-2 text-sm tabular text-ink outline-none placeholder:text-ink-faint hover:bg-hover focus:bg-hover"
    />
  );
}

function FileProp({ item, onChange }: { item: ContentItem; onChange: (path: string | null) => void }) {
  // A file linked on the other kind of device (phone or computer) is not looked for here.
  const here = !!item.filePath && isPhoneFile(item.filePath) === isAndroidApp;
  const info = useQuery({
    queryKey: [...qk.content, "file", item.filePath],
    queryFn: () => native.fileInfo(item.filePath!),
    enabled: isDesktop && here,
  });
  if (!isDesktop) {
    return <span className="text-xs text-ink-faint">Vincular arquivos está disponível no aplicativo.</span>;
  }
  const pick = async () => {
    try {
      const path = await native.pickAnyFile();
      if (path) onChange(path);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  if (!item.filePath) {
    return (
      <button type="button" onClick={() => void pick()} className="-ml-2 flex h-[28px] items-center gap-2 rounded-ctl px-2 text-sm text-ink-faint hover:bg-hover hover:text-ink">
        <Paperclip size={13} /> Vincular arquivo
      </button>
    );
  }
  const missing = info.data && !info.data.exists;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1">
      <span
        title={item.filePath}
        className={cn("flex min-w-0 items-center gap-1.5 text-sm", missing ? "text-danger" : "text-ink")}
      >
        {missing ? <FileWarning size={13} className="shrink-0" /> : <Paperclip size={13} className="shrink-0 text-ink-faint" />}
        <span className="truncate">{fileName(item.filePath)}</span>
      </span>
      {info.data?.exists && <span className="shrink-0 text-xs text-ink-faint">{fmt.bytes(info.data.sizeBytes)}</span>}
      {missing && <span className="shrink-0 text-xs text-danger">não encontrado</span>}
      {!here && <span className="shrink-0 text-xs text-ink-faint">{isAndroidApp ? "no computador" : "no celular"}</span>}
      <span className="ml-auto flex shrink-0">
        {info.data?.exists && (
          <IconButton label={isAndroidApp ? "Abrir o arquivo" : "Mostrar na pasta"} onClick={() => void native.revealInFolder(item.filePath!).catch((e) => toast.error(errorMessage(e)))}>
            <FolderOpen size={13} />
          </IconButton>
        )}
        <IconButton label="Trocar arquivo" onClick={() => void pick()}>
          <Paperclip size={13} />
        </IconButton>
        <IconButton label="Desvincular arquivo" onClick={() => onChange(null)}>
          <X size={13} />
        </IconButton>
      </span>
    </div>
  );
}

function Subtasks({ contentId }: { contentId: string }) {
  const session = useSession();
  const write = useWrite();
  const [draft, setDraft] = useState("");
  const tasks = useQuery({ queryKey: [...qk.content, "tasks", contentId], queryFn: () => listTasks(session, contentId) });
  const list = tasks.data ?? [];
  const done = list.filter((t) => t.done).length;

  return (
    <section className="mt-6" aria-labelledby="tasks-h">
      <h3 id="tasks-h" className="mb-1.5 flex items-center gap-2 text-xs text-ink-faint">
        Subtarefas
        {list.length > 0 && (
          <span className="tabular">
            {done}/{list.length}
          </span>
        )}
      </h3>
      <ul className="space-y-px">
        {list.map((t) => (
          <li key={t.id} className="group -mx-2 flex h-8 items-center gap-2.5 rounded-ctl px-2 hover:bg-hover">
            <input
              type="checkbox"
              checked={t.done}
              onChange={(e) => void write(() => setTaskDone(session, t.id, e.target.checked))}
              aria-label={t.done ? `Reabrir: ${t.title}` : `Concluir: ${t.title}`}
              className="size-[14px] shrink-0 accent-[var(--color-tally)]"
            />
            <input
              defaultValue={t.title}
              key={t.title}
              aria-label="Subtarefa"
              onBlur={(e) => {
                const v = e.target.value;
                if (v.trim() && v.trim() !== t.title) void write(() => renameTask(session, t.id, v));
                else e.target.value = t.title;
              }}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLElement).blur()}
              className={cn(
                "min-w-0 flex-1 bg-transparent text-sm outline-none",
                t.done ? "text-ink-faint line-through decoration-ink-faint" : "text-ink",
              )}
            />
            <IconButton
              label="Remover subtarefa"
              onClick={() => void write(() => removeTask(session, t.id))}
              className="opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 focus-visible:opacity-100"
            >
              <X size={13} />
            </IconButton>
          </li>
        ))}
      </ul>
      <form
        className="-mx-2 mt-0.5 flex h-8 items-center gap-2.5 px-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          if (await write(() => addTask(session, contentId, draft))) setDraft("");
        }}
      >
        <Plus size={14} className="shrink-0 text-ink-faint" />
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Adicionar subtarefa"
          aria-label="Nova subtarefa"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-faint"
        />
      </form>
    </section>
  );
}

function References({ contentId }: { contentId: string }) {
  const session = useSession();
  const write = useWrite();
  const [url, setUrl] = useState("");
  const refs = useQuery({
    queryKey: [...qk.content, "refs", contentId],
    queryFn: () => listReferences(session, contentId, "content"),
  });
  return (
    <section className="mt-6" aria-labelledby="c-refs-h">
      <h3 id="c-refs-h" className="mb-1.5 text-xs text-ink-faint">
        Referências
      </h3>
      <ul className="space-y-px">
        {refs.data?.map((r) => (
          <li key={r.id} className="group -mx-2 flex h-8 items-center gap-2 rounded-ctl px-2 hover:bg-hover">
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
              onClick={() => void write(() => removeReference(session, contentId, r.id, "content"))}
            >
              <X size={13} />
            </IconButton>
          </li>
        ))}
      </ul>
      <form
        className="mt-1 flex items-center gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await write(() => addReference(session, contentId, { url }, "content"))) setUrl("");
        }}
      >
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Colar link de referência"
          aria-label="Link da referência"
          className="h-[28px] min-w-0 flex-1 rounded-ctl border border-line bg-transparent px-2 text-sm outline-none placeholder:text-ink-faint focus:border-line-strong"
        />
        <Button type="submit" size="sm" icon={<Plus size={13} />} disabled={!url.trim()}>
          Adicionar
        </Button>
      </form>
    </section>
  );
}

function History({ contentId }: { contentId: string }) {
  const session = useSession();
  const [open, setOpen] = useState(false);
  const history = useQuery({
    queryKey: [...qk.content, "history", contentId],
    queryFn: () => listHistory(session, contentId),
  });
  const entries = compactHistory(history.data ?? []);
  const shown = open ? entries : entries.slice(0, 5);
  return (
    <section className="mt-6" aria-labelledby="hist-h">
      <h3 id="hist-h" className="mb-1.5 text-xs text-ink-faint">
        Histórico de alterações
      </h3>
      <ol className="relative ml-1 border-l border-line pl-4">
        {shown.map((e) => (
          <li key={e.id} className="relative py-1">
            <span className="absolute top-[11px] -left-[19.5px] size-[6px] rounded-full bg-line-strong" />
            <p className="text-[12.5px] leading-snug text-ink-muted">{describeHistory(e)}</p>
            <p className="text-[11px] text-ink-faint tabular">{fmt.dateTime(e.at)}</p>
          </li>
        ))}
      </ol>
      {entries.length > 5 && (
        <button type="button" onClick={() => setOpen(!open)} className="mt-1 ml-5 text-xs text-ink-faint hover:text-ink">
          {open ? "Mostrar menos" : `Mostrar tudo (${entries.length})`}
        </button>
      )}
    </section>
  );
}

/** Tests this card takes part in; shown only when there are any. */
function ExperimentsProp({ contentId }: { contentId: string }) {
  const session = useSession();
  const q = useQuery({ queryKey: [...qk.experiments, "for", contentId], queryFn: () => experimentsFor(session, contentId) });
  if (!q.data?.length) return null;
  return (
    <Prop label="Experimentos">
      <div className="-ml-2 flex flex-col">
        {q.data.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => navigate({ module: "experiments", item: x.id })}
            className="flex h-[28px] items-center gap-2 truncate rounded-ctl px-2 text-left text-sm text-ink-muted hover:bg-hover hover:text-ink"
          >
            <span className="truncate">{x.title}</span>
            <span className="shrink-0 text-xs text-ink-faint">{ARM_LABEL[x.arm].toLowerCase()}</span>
          </button>
        ))}
      </div>
    </Prop>
  );
}
