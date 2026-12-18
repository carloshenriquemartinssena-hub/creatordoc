import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { SearchX } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useSession } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { AutoTextarea, Input, Label } from "@/components/ui/Field";
import { errorMessage, toast } from "@/components/ui/Toast";
import { createIdea } from "@/services/repos/ideas";
import { dismissGap, GAP_DISCLAIMER, GAP_LIMITS, listGaps, MIN_CATALOG, showDismissedGaps, type Gap } from "@/services/repos/gaps";
import { undoFeedback } from "@/services/repos/productivity";

const KIND_LABEL: Record<Gap["kind"], string> = {
  platform_unused: "Plataforma",
  format_unused: "Formato",
  niche_unexplored: "Nicho",
  ideas_piling: "Ideias acumuladas",
  series_stalled: "Série",
  ideas_idle: "Ideias paradas",
};

export function GapsView() {
  const session = useSession();
  const invalidate = useInvalidate();
  const report = useQuery({ queryKey: [...qk.strategy, "gaps"], queryFn: () => listGaps(session), staleTime: 0 });
  const [draft, setDraft] = useState<Extract<Gap["action"], { type: "idea" }> | null>(null);

  if (report.isLoading || !report.data) return null;
  const { gaps, catalog, profileEmpty, hidden } = report.data;

  async function dismiss(g: Gap) {
    try {
      const id = await dismissGap(session, g);
      await invalidate("strategy");
      toast.ok("Lacuna dispensada por 90 dias", {
        label: "Desfazer",
        run: () => void undoFeedback(session, id).then(() => invalidate("strategy")),
      });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  function open(g: Gap) {
    const a = g.action;
    if (a.type === "idea") setDraft(a);
    else if (a.type === "series") navigate({ module: "strategy", item: `series:${a.seriesId}` });
    else navigate({ module: "ideavault" });
  }

  return (
    <div className="max-w-[860px] space-y-6 px-6 py-5">
      <p className="max-w-[640px] text-xs leading-relaxed text-ink-muted">{GAP_DISCLAIMER}</p>

      {catalog < MIN_CATALOG ? (
        <Empty
          title="Ainda há pouco para comparar"
          text={`O Gap Finder começa a partir de ${MIN_CATALOG} conteúdos e ideias somados. Você tem ${catalog}.`}
        />
      ) : profileEmpty && gaps.length === 0 ? (
        <Empty
          title="Seu perfil não diz plataformas, formatos nem nichos secundários"
          text="Sem isso, só dá para olhar as ideias e séries. Complete o perfil para comparar o catálogo com o que você planeja fazer."
          action={{ label: "Abrir o perfil", run: () => navigate({ module: "settings", item: "profile" }) }}
        />
      ) : gaps.length === 0 ? (
        <Empty title="Nenhuma lacuna encontrada" text="O catálogo cobre as plataformas, formatos e nichos do seu perfil, e nenhuma série ou grupo de ideias está parado." />
      ) : (
        <ul className="space-y-5">
          {gaps.map((g) => (
            <li key={`${g.kind}/${g.subject}`}>
              <p className="text-xs text-ink-faint">{KIND_LABEL[g.kind]}</p>
              <h3 className="mt-0.5 text-sm font-medium">{g.title}</h3>
              <p className="mt-1 max-w-[680px] text-sm leading-relaxed text-ink-muted">{g.evidence}</p>
              {g.items.length > 0 && g.items[0]!.type === "idea" && (
                <ul className="mt-1.5 flex flex-wrap gap-1">
                  {g.items.slice(0, 8).map((it) => (
                    <li key={it.id}>
                      <button
                        type="button"
                        onClick={() => navigate({ module: "ideavault", item: it.id })}
                        className="h-6 max-w-[240px] truncate rounded-[4px] border border-line px-2 text-xs text-ink-muted hover:text-ink"
                      >
                        {it.title}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-2 flex items-center gap-1">
                <Button size="sm" onClick={() => open(g)}>
                  {g.action.label}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void dismiss(g)}>
                  Dispensar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <footer className="space-y-2 border-t border-line pt-4 text-xs text-ink-faint">
        <p>Limites desta comparação:</p>
        <ul className="list-disc space-y-0.5 pl-4">
          {GAP_LIMITS.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        {hidden > 0 && (
          <p>
            {hidden === 1 ? "1 lacuna dispensada está oculta." : `${hidden} lacunas dispensadas estão ocultas.`}{" "}
            <button
              type="button"
              className="text-ink-muted underline-offset-2 hover:text-ink hover:underline"
              onClick={() => void showDismissedGaps(session).then(() => invalidate("strategy"))}
            >
              Mostrar de novo
            </button>
          </p>
        )}
      </footer>
      <GapIdeaDialog draft={draft} onClose={() => setDraft(null)} />
    </div>
  );
}

function Empty({ title, text, action }: { title: string; text: string; action?: { label: string; run: () => void } }) {
  return (
    <div className="max-w-[560px] py-6">
      <SearchX size={20} className="text-ink-faint" />
      <h2 className="mt-2 text-sm font-semibold">{title}</h2>
      <p className="mt-1 text-sm leading-relaxed text-ink-muted">{text}</p>
      {action && (
        <Button size="sm" className="mt-3" onClick={action.run}>
          {action.label}
        </Button>
      )}
    </div>
  );
}

/** The creator writes the idea; the gap only fills in where it came from. */
function GapIdeaDialog({ draft, onClose }: { draft: Extract<Gap["action"], { type: "idea" }> | null; onClose: () => void }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!draft) return;
    setTitle(draft.title);
    setDescription(draft.description);
    setError(null);
  }, [draft]);

  async function submit() {
    if (!draft) return;
    try {
      const id = await createIdea(session, { title, description, category: draft.category });
      await invalidate("ideas", "activities", "stats", "strategy");
      onClose();
      toast.ok("Ideia criada", { label: "Abrir", run: () => navigate({ module: "ideavault", item: id }) });
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Dialog
      open={!!draft}
      onClose={onClose}
      title="Nova ideia a partir da lacuna"
      width={520}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={!title.trim()} onClick={() => void submit()}>
            Criar ideia
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div>
          <Label htmlFor="gap-title">Título</Label>
          <Input id="gap-title" data-autofocus value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Escreva a ideia" />
        </div>
        <div>
          <Label htmlFor="gap-desc">Descrição</Label>
          <AutoTextarea id="gap-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        {draft?.category && <p className="text-xs text-ink-faint">Categoria: {draft.category}</p>}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
