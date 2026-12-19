import { useQuery } from "@tanstack/react-query";
import { LayoutTemplate, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate, useRoute } from "@/app/router";
import { useSession } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { AutoTextarea } from "@/components/ui/Field";
import { errorMessage, toast } from "@/components/ui/Toast";
import { useAutosave } from "@/hooks/useAutosave";
import { PageHeader } from "@/layouts/PageHeader";
import { cn } from "@/lib/cn";
import { formatDuration } from "@/lib/parse";
import { fmt } from "@/lib/time";
import { DurationProp } from "@/modules/content/ContentInspector";
import { PlatformPicker, PriorityPicker, Prop } from "@/modules/content/pickers";
import { PLATFORM_LABEL } from "@/services/repos/content";
import {
  STARTER_TEMPLATES,
  createTemplate,
  deleteTemplate,
  getTemplate,
  listTemplates,
  restoreTemplate,
  updateTemplate,
  useTemplate,
  type Template,
  type TemplateInput,
} from "@/services/repos/templates";

function useRun() {
  const invalidate = useInvalidate();
  return async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      await invalidate("templates");
      if (ok) toast.ok(ok);
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    }
  };
}

function Editor({ t, onClose }: { t: Template; onClose: () => void }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const run = useRun();
  const save = (patch: Partial<TemplateInput>) =>
    updateTemplate(session, t.id, patch)
      .then(() => invalidate("templates"))
      .then(() => {})
      .catch((e) => {
        toast.error(errorMessage(e));
        throw e;
      });
  const name = useAutosave(t.id, t.name, (v) => save({ name: v }));
  const description = useAutosave(t.id, t.description, (v) => save({ description: v }));
  const title = useAutosave(t.id, t.title, (v) => save({ title: v }));
  const script = useAutosave(t.id, t.script, (v) => save({ script: v }));
  const notes = useAutosave(t.id, t.notes, (v) => save({ notes: v }));
  const checklist = useAutosave(t.id, t.checklist.join("\n"), (v) => save({ checklist: v.split("\n") }));

  async function use() {
    try {
      const id = await useTemplate(session, t.id);
      await invalidate("content", "activities", "stats", "templates");
      navigate({ module: "production", item: id });
      toast.ok("Conteúdo criado a partir do template");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function remove() {
    try {
      const when = await deleteTemplate(session, t.id);
      await invalidate("templates");
      onClose();
      toast.ok("Template excluído", {
        label: "Desfazer",
        run: () => void run(() => restoreTemplate(session, t.id, when)).then(() => navigate({ module: "templates", item: t.id })),
      });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const field = "-ml-2 h-[28px] w-full rounded-ctl bg-transparent px-2 text-sm text-ink outline-none placeholder:text-ink-faint hover:bg-hover focus:bg-hover";

  return (
    <aside aria-label="Editar template" className="flex w-[480px] shrink-0 flex-col border-l border-line bg-canvas max-md:fixed max-md:inset-x-0 max-md:top-12 max-md:bottom-0 max-md:z-20 max-md:w-full max-md:border-l-0">
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-line px-3">
        <span className="pl-1 text-xs text-ink-faint">
          {t.usedCount ? `Usado ${fmt.count(t.usedCount, "vez", "vezes")}` : "Ainda não usado"}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <Button size="sm" variant="primary" onClick={() => void use()}>
            Criar conteúdo
          </Button>
          <IconButton label="Excluir template" onClick={() => void remove()} className="hover:text-danger">
            <Trash2 size={14} />
          </IconButton>
          <span className="mx-1 h-4 w-px bg-line" />
          <IconButton label="Fechar" onClick={onClose}>
            <X size={15} />
          </IconButton>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-6 pt-5 pb-8">
        <input
          aria-label="Nome do template"
          value={name.value}
          onChange={(e) => name.onChange(e.target.value)}
          onBlur={() => void name.flush().catch(() => {})}
          className="condensed w-full bg-transparent text-[22px] font-semibold outline-none"
        />
        <input
          aria-label="Para que serve"
          value={description.value}
          onChange={(e) => description.onChange(e.target.value)}
          onBlur={() => void description.flush().catch(() => {})}
          placeholder="Para que serve este template"
          className="mt-1 w-full bg-transparent text-sm text-ink-muted outline-none placeholder:text-ink-faint"
        />
        <div className="mt-4 space-y-0.5">
          <Prop label="Título">
            <input
              aria-label="Título sugerido"
              value={title.value}
              onChange={(e) => title.onChange(e.target.value)}
              onBlur={() => void title.flush().catch(() => {})}
              placeholder="Sugestão de título (opcional)"
              className={field}
            />
          </Prop>
          <Prop label="Plataformas">
            <PlatformPicker value={t.platforms} onChange={(platforms) => void run(() => updateTemplate(session, t.id, { platforms }))} />
          </Prop>
          <Prop label="Prioridade">
            <PriorityPicker value={t.priority} onChange={(priority) => void run(() => updateTemplate(session, t.id, { priority }))} />
          </Prop>
          <Prop label="Duração">
            <DurationProp
              value={t.durationSeconds}
              onCommit={(durationSeconds) => void run(() => updateTemplate(session, t.id, { durationSeconds }))}
            />
          </Prop>
        </div>
        <section className="mt-6">
          <h3 id="tpl-script" className="mb-1.5 text-xs text-ink-faint">
            Roteiro base
          </h3>
          <AutoTextarea
            aria-labelledby="tpl-script"
            value={script.value}
            onChange={(e) => script.onChange(e.target.value)}
            onBlur={() => void script.flush().catch(() => {})}
            placeholder={"Gancho:\n\nDesenvolvimento:\n\nFinal:"}
            minRows={4}
          />
        </section>
        <section className="mt-6">
          <h3 id="tpl-check" className="mb-1.5 text-xs text-ink-faint">
            Subtarefas (uma por linha)
          </h3>
          <AutoTextarea
            aria-labelledby="tpl-check"
            value={checklist.value}
            onChange={(e) => checklist.onChange(e.target.value)}
            onBlur={() => void checklist.flush().catch(() => {})}
            placeholder={"Escrever o gancho\nGravar\nCapa"}
            minRows={3}
          />
        </section>
        <section className="mt-6">
          <h3 id="tpl-notes" className="mb-1.5 text-xs text-ink-faint">
            Anotações
          </h3>
          <AutoTextarea
            aria-labelledby="tpl-notes"
            value={notes.value}
            onChange={(e) => notes.onChange(e.target.value)}
            onBlur={() => void notes.flush().catch(() => {})}
            placeholder="Luz, enquadramento, música, lembretes..."
            minRows={2}
          />
        </section>
      </div>
    </aside>
  );
}

export function Templates() {
  const session = useSession();
  const route = useRoute();
  const run = useRun();
  const selectedId = route.item ?? null;
  const [adding, setAdding] = useState(false);
  const list = useQuery({ queryKey: [...qk.templates, "list"], queryFn: () => listTemplates(session) });
  const selected = useQuery({
    queryKey: [...qk.templates, "one", selectedId],
    queryFn: () => getTemplate(session, selectedId!),
    enabled: !!selectedId,
  });

  async function create() {
    setAdding(true);
    const names = new Set((list.data ?? []).map((t) => t.name.toLocaleLowerCase()));
    let name = "Novo template";
    for (let i = 2; names.has(name.toLocaleLowerCase()); i++) name = `Novo template ${i}`;
    try {
      const id = await createTemplate(session, { name });
      await run(async () => {});
      navigate({ module: "templates", item: id });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setAdding(false);
    }
  }

  async function addStarters() {
    const have = new Set((list.data ?? []).map((t) => t.name.toLocaleLowerCase()));
    await run(async () => {
      for (const t of STARTER_TEMPLATES) if (!have.has(t.name.toLocaleLowerCase())) await createTemplate(session, t);
    }, "Modelos prontos adicionados");
  }

  const items = list.data ?? [];
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Templates" meta={list.data ? fmt.count(items.length, "template", "templates") : undefined}>
        <Button variant="primary" icon={<Plus size={14} />} disabled={adding} onClick={() => void create()}>
          Novo template
        </Button>
      </PageHeader>
      <div className="flex min-h-0 flex-1">
        <section aria-label="Templates" className="flex min-w-0 flex-1 flex-col overflow-y-auto">
          {list.isSuccess && items.length === 0 ? (
            <div className="flex flex-1 items-center justify-center p-8">
              <div className="max-w-md text-center">
                <h2 className="condensed text-[20px] font-semibold">Comece cada conteúdo meio pronto</h2>
                <p className="mt-2 text-sm text-ink-muted">
                  Um template guarda o que se repete: plataformas, roteiro base, subtarefas e anotações. Ao criar um conteúdo, escolha o
                  template e tudo isso já vem preenchido. Você também pode salvar um conteúdo existente como template.
                </p>
                <div className="mt-5 flex justify-center gap-2">
                  <Button onClick={() => void addStarters()}>Adicionar 3 modelos prontos</Button>
                  <Button variant="primary" icon={<Plus size={14} />} onClick={() => void create()}>
                    Novo template
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <ul>
              {items.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => navigate({ module: "templates", item: t.id })}
                    aria-current={t.id === selectedId ? "true" : undefined}
                    className={cn(
                      "flex w-full items-start gap-3 border-b border-line/60 px-6 py-3 text-left transition-colors",
                      t.id === selectedId ? "bg-active" : "hover:bg-hover",
                    )}
                  >
                    <LayoutTemplate size={15} className="mt-0.5 shrink-0 text-ink-faint" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{t.name}</span>
                      {t.description && <span className="mt-0.5 block truncate text-xs text-ink-muted">{t.description}</span>}
                      <span className="mt-1 block text-xs text-ink-faint">
                        {[
                          t.platforms.map((p) => PLATFORM_LABEL[p.platform]).join(", "),
                          t.durationSeconds && formatDuration(t.durationSeconds),
                          t.checklist.length && fmt.count(t.checklist.length, "subtarefa", "subtarefas"),
                          t.script && "roteiro base",
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Vazio"}
                      </span>
                    </span>
                    {t.usedCount > 0 && <span className="shrink-0 text-xs text-ink-faint tabular">{fmt.count(t.usedCount, "uso", "usos")}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        {selectedId && selected.data && <Editor t={selected.data} onClose={() => navigate({ module: "templates" })} />}
      </div>
    </div>
  );
}
