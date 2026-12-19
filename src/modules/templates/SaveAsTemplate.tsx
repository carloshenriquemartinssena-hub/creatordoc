import { useState } from "react";
import { LayoutTemplate } from "lucide-react";
import { useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useSession } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { Popover } from "@/components/ui/Popover";
import { errorMessage, toast } from "@/components/ui/Toast";
import { templateFromContent } from "@/services/repos/templates";

/** Saves a content's shape (platforms, script, checklist, notes) as a template. */
export function SaveAsTemplate({ contentId, title }: { contentId: string; title: string }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const [name, setName] = useState("");

  async function save(close: () => void) {
    try {
      const id = await templateFromContent(session, contentId, name || title);
      await invalidate("templates");
      close();
      setName("");
      toast.ok("Template salvo", { label: "Abrir", run: () => navigate({ module: "templates", item: id }) });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <Popover
      width={300}
      align="end"
      trigger={({ toggle }) => (
        <button
          type="button"
          onClick={toggle}
          aria-label="Salvar como template"
          title="Salvar como template"
          className="flex size-[28px] items-center justify-center rounded-ctl text-ink-muted transition-colors hover:bg-hover hover:text-ink"
        >
          <LayoutTemplate size={14} />
        </button>
      )}
    >
      {(close) => (
        <form
          className="p-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save(close);
          }}
        >
          <div className="text-sm font-medium">Salvar como template</div>
          <p className="mt-0.5 text-xs text-ink-muted">Leva plataformas, roteiro, subtarefas e anotações. Datas e etapa ficam de fora.</p>
          <input
            data-autofocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={title}
            aria-label="Nome do template"
            className="mt-2 h-[30px] w-full rounded-ctl border border-line bg-transparent px-2 text-sm outline-none focus:border-line-strong"
          />
          <div className="mt-2 flex justify-end">
            <Button size="sm" variant="primary" type="submit">
              Salvar
            </Button>
          </div>
        </form>
      )}
    </Popover>
  );
}
