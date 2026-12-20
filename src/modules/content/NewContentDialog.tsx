import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LayoutTemplate } from "lucide-react";
import type { DialogPreset } from "@/app/actions";
import { qk, useInvalidate } from "@/app/queries";
import { navigate, useRoute } from "@/app/router";
import { useSession } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { AutoTextarea } from "@/components/ui/Field";
import { Kbd, MOD } from "@/components/ui/Kbd";
import { MenuItem, Popover } from "@/components/ui/Popover";
import { listTemplates, type Template } from "@/services/repos/templates";
import { errorMessage, toast } from "@/components/ui/Toast";
import { createContent, type ContentPlatform, type Priority, type Stage } from "@/services/repos/content";
import { DateField, TimeField } from "./fields";
import { PlatformPicker, PriorityPicker, Prop, StagePicker } from "./pickers";

export function NewContentDialog({ open, onClose, preset }: { open: boolean; onClose: () => void; preset: DialogPreset }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const route = useRoute();
  const titleRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [stage, setStage] = useState<Stage>("backlog");
  const [priority, setPriority] = useState<Priority>("none");
  const [platforms, setPlatforms] = useState<ContentPlatform[]>([]);
  const [date, setDate] = useState<string | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [template, setTemplate] = useState<Template | null>(null);
  const templates = useQuery({ queryKey: [...qk.templates, "list"], queryFn: () => listTemplates(session), enabled: open });

  function applyTemplate(t: Template | null) {
    setTemplate(t);
    setError(null);
    if (!t) return;
    setPriority(t.priority);
    setPlatforms(t.platforms);
    if (!title.trim() && t.title) setTitle(t.title);
  }

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setDescription("");
    // Something placed on the calendar is planned; elsewhere it starts in the backlog.
    setStage(preset.stage ?? (preset.date ? "approved" : "backlog"));
    setPriority("none");
    setPlatforms([]);
    setDate(preset.date ?? null);
    setMinutes(preset.minutes ?? null);
    setError(null);
    setTemplate(null);
  }, [open]);

  async function submit() {
    if (!title.trim() && !template) {
      setError("Dê um título ao conteúdo.");
      titleRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      const id = await createContent(session, {
        title: title.trim() || template?.title || template?.name || title,
        description,
        stage,
        priority,
        platforms,
        schedule: date ? { date, minutes } : null,
        ...(template && {
          notes: template.notes,
          script: template.script,
          durationSeconds: template.durationSeconds,
          tasks: template.checklist,
          templateId: template.id,
        }),
      });
      await invalidate("content", "activities", "stats", "templates");
      onClose();
      if (route.module === "production" || route.module === "calendar") {
        navigate({ module: route.module, item: id });
        toast.ok("Conteúdo criado");
      } else {
        toast.ok("Conteúdo criado", { label: "Abrir", run: () => navigate({ module: "production", item: id }) });
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Novo conteúdo"
      width={560}
      footer={
        <>
          <span className="mr-auto flex items-center gap-1.5 text-xs text-ink-faint max-md:hidden">
            <Kbd>{MOD}</Kbd>
            <Kbd>Enter</Kbd> para criar
          </span>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => void submit()} disabled={saving}>
            Criar conteúdo
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void submit();
          }
        }}
        className="space-y-4"
      >
        <div>
          <input
            ref={titleRef}
            data-autofocus
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setError(null);
            }}
            aria-label="Título do conteúdo"
            aria-invalid={!!error}
            placeholder="Título do vídeo, post ou série"
            className="w-full bg-transparent text-[18px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-ink-faint"
          />
          {error && (
            <p role="alert" className="mt-1.5 text-xs text-danger">
              {error}
            </p>
          )}
        </div>
        <AutoTextarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Descrição (opcional)"
          minRows={2}
          aria-label="Descrição"
        />
        <div className="space-y-0.5 border-t border-line pt-3">
          {(templates.data?.length ?? 0) > 0 && (
            <Prop label="Template">
              <Popover
                width={280}
                trigger={({ toggle }) => (
                  <button
                    type="button"
                    onClick={toggle}
                    className="-ml-2 flex h-[28px] items-center gap-2 rounded-ctl px-2 text-sm hover:bg-hover"
                  >
                    <LayoutTemplate size={14} className="text-ink-faint" />
                    {template ? template.name : <span className="text-ink-faint">Começar do zero</span>}
                  </button>
                )}
              >
                {(close) => (
                  <>
                    <MenuItem active={!template} onSelect={() => (close(), applyTemplate(null))}>
                      Começar do zero
                    </MenuItem>
                    {templates.data!.map((t) => (
                      <MenuItem key={t.id} active={template?.id === t.id} onSelect={() => (close(), applyTemplate(t))}>
                        {t.name}
                      </MenuItem>
                    ))}
                  </>
                )}
              </Popover>
              {template && (
                <span className="ml-2 truncate text-xs text-ink-faint">
                  {[template.script && "roteiro", template.checklist.length && `${template.checklist.length} subtarefas`, template.notes && "anotações"]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
            </Prop>
          )}
          <Prop label="Etapa">
            <StagePicker value={stage} onChange={setStage} />
          </Prop>
          <Prop label="Prioridade">
            <PriorityPicker value={priority} onChange={setPriority} />
          </Prop>
          <Prop label="Plataformas">
            <PlatformPicker value={platforms} onChange={setPlatforms} />
          </Prop>
          <Prop label="Data">
            <DateField label="Data planejada" value={date} onCommit={setDate} className="-ml-2" />
            {date && <TimeField immediate label="Horário" value={minutes} onCommit={setMinutes} />}
            {date && minutes == null && <span className="text-xs text-ink-faint">dia inteiro</span>}
          </Prop>
        </div>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
