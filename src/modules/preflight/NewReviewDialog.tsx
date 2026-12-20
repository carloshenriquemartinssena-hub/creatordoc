import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Lightbulb, Search } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { PlatformMark, StageGlyph } from "@/components/ui/Glyph";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { fold } from "@/services/db/fold";
import { listBoard, PLATFORM_FORMATS, PLATFORM_LABEL, PLATFORMS, type Platform } from "@/services/repos/content";
import { listIdeas } from "@/services/repos/ideas";
import { runReview, startReview, type SubjectType } from "@/services/repos/preflight";
import { ANALYSIS_LABEL, type AnalysisId } from "@/services/preflight/types";

export interface NewReviewPreset {
  subjectType?: SubjectType;
  subjectId?: string;
}

const ANALYSIS_HINT: Record<AnalysisId, string> = {
  quality: "Título, descrição, limites da plataforma, duração e o seu perfil.",
  hook: "Abertura e estrutura do roteiro.",
  cover: "Proporção, resolução, contraste e detalhes das capas que você adicionar.",
  persona: "Reações simuladas de personas, com uma IA que você conectar.",
};

export function NewReviewDialog({ preset, onClose }: { preset: NewReviewPreset | null; onClose: () => void }) {
  const { session } = useApp();
  const invalidate = useInvalidate();
  const open = preset != null;
  const content = useQuery({ queryKey: [...qk.content, "board-all"], queryFn: () => listBoard(session), enabled: open });
  const ideas = useQuery({ queryKey: [...qk.ideas, "all-for-review"], queryFn: () => listIdeas(session, {}), enabled: open });

  const [subject, setSubject] = useState<{ type: SubjectType; id: string } | null>(null);
  const [term, setTerm] = useState("");
  const [platform, setPlatform] = useState<Platform>("youtube");
  const [format, setFormat] = useState("video");
  const [analyses, setAnalyses] = useState<AnalysisId[]>(["quality", "hook", "cover"]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSubject(preset?.subjectId && preset.subjectType ? { type: preset.subjectType, id: preset.subjectId } : null);
    setTerm("");
    setAnalyses(["quality", "hook", "cover"]);
  }, [open, preset]);

  const chosenContent = subject?.type === "content" ? content.data?.find((c) => c.id === subject.id) : undefined;
  const chosenIdea = subject?.type === "idea" ? ideas.data?.find((i) => i.id === subject.id) : undefined;

  // Platform and format follow what the card already says.
  useEffect(() => {
    const first = chosenContent?.platforms[0];
    if (first) {
      setPlatform(first.platform);
      setFormat(first.format);
    }
  }, [chosenContent]);

  useEffect(() => {
    if (!PLATFORM_FORMATS[platform].some((f) => f.id === format)) {
      const own = chosenContent?.platforms.find((p) => p.platform === platform)?.format;
      setFormat(own ?? PLATFORM_FORMATS[platform][0]!.id);
    }
  }, [platform, format, chosenContent]);

  const f = fold(term.trim());
  const contentList = useMemo(
    () => (content.data ?? []).filter((c) => c.stage !== "published" && (!f || fold(c.title).includes(f))).slice(0, 40),
    [content.data, f],
  );
  const ideaList = useMemo(
    () => (ideas.data ?? []).filter((i) => i.status !== "converted" && (!f || fold(i.title).includes(f))).slice(0, 20),
    [ideas.data, f],
  );

  async function submit() {
    if (!subject) return;
    setBusy(true);
    try {
      const id = await startReview(session, { subjectType: subject.type, subjectId: subject.id, platform, format });
      await runReview(session, id, analyses);
      await invalidate("preflight", "content");
      onClose();
      navigate({ module: "preflight", item: id });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const toggle = (a: AnalysisId) => setAnalyses((list) => (list.includes(a) ? list.filter((x) => x !== a) : [...list, a]));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Nova revisão"
      description="Escolha o que revisar, para qual plataforma e quais análises rodar."
      width={600}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={!subject || busy} onClick={() => void submit()}>
            {busy ? "Avaliando…" : "Avaliar"}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <section>
          <h3 className="mb-1.5 text-xs text-ink-muted">O que revisar</h3>
          {subject && (chosenContent || chosenIdea) ? (
            <div className="flex h-9 items-center gap-2.5 rounded-ctl border border-line-strong px-2.5 text-sm">
              {chosenContent ? <StageGlyph stage={chosenContent.stage} /> : <Lightbulb size={14} className="text-ink-muted" />}
              <span className="flex-1 truncate">{chosenContent?.title ?? chosenIdea?.title}</span>
              {!preset?.subjectId && (
                <button type="button" className="text-xs text-ink-muted hover:text-ink" onClick={() => setSubject(null)}>
                  Trocar
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-ctl border border-line-strong">
              <div className="flex h-9 items-center gap-2 border-b border-line px-2.5">
                <Search size={14} className="text-ink-faint" />
                <input
                  data-autofocus
                  aria-label="Buscar conteúdo ou ideia"
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  placeholder="Buscar conteúdo ou ideia"
                  className="h-full flex-1 bg-transparent text-sm outline-none placeholder:text-ink-faint"
                />
              </div>
              <ul className="max-h-[240px] overflow-y-auto p-1" aria-label="Conteúdos e ideias">
                {contentList.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => setSubject({ type: "content", id: c.id })}
                      className="flex h-8 w-full items-center gap-2.5 rounded-[6px] px-2 text-left text-sm hover:bg-hover"
                    >
                      <StageGlyph stage={c.stage} />
                      <span className="flex-1 truncate">{c.title}</span>
                      <span className="flex gap-1">
                        {c.platforms.map((p) => (
                          <PlatformMark key={p.platform} platform={p.platform} muted />
                        ))}
                      </span>
                    </button>
                  </li>
                ))}
                {ideaList.map((i) => (
                  <li key={i.id}>
                    <button
                      type="button"
                      onClick={() => setSubject({ type: "idea", id: i.id })}
                      className="flex h-8 w-full items-center gap-2.5 rounded-[6px] px-2 text-left text-sm hover:bg-hover"
                    >
                      <Lightbulb size={14} className="text-ink-faint" />
                      <span className="flex-1 truncate">{i.title}</span>
                      <span className="text-xs text-ink-faint">ideia</span>
                    </button>
                  </li>
                ))}
                {contentList.length === 0 && ideaList.length === 0 && (
                  <li className="px-2 py-3 text-sm text-ink-faint">
                    {term ? "Nada encontrado." : "Crie um conteúdo ou uma ideia primeiro."}
                  </li>
                )}
              </ul>
            </div>
          )}
        </section>

        <section className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
          <div>
            <h3 className="mb-1.5 text-xs text-ink-muted">Plataforma</h3>
            <div role="radiogroup" aria-label="Plataforma" className="flex rounded-ctl border border-line p-0.5">
              {PLATFORMS.map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={platform === p}
                  onClick={() => setPlatform(p)}
                  className={cn(
                    "flex h-[26px] flex-1 items-center justify-center gap-1.5 rounded-[4px] text-xs transition-colors",
                    platform === p ? "bg-active text-ink" : "text-ink-muted hover:text-ink",
                  )}
                >
                  <PlatformMark platform={p} muted={platform !== p} />
                  {PLATFORM_LABEL[p]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <h3 className="mb-1.5 text-xs text-ink-muted">Formato</h3>
            <div role="radiogroup" aria-label="Formato" className="flex flex-wrap gap-1">
              {PLATFORM_FORMATS[platform].map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="radio"
                  aria-checked={format === x.id}
                  onClick={() => setFormat(x.id)}
                  className={cn(
                    "h-[26px] rounded-[4px] border px-2 text-xs transition-colors",
                    format === x.id ? "border-tally/60 text-ink" : "border-line text-ink-muted hover:text-ink",
                  )}
                >
                  {x.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section>
          <h3 className="mb-1.5 text-xs text-ink-muted">Análises</h3>
          <ul className="space-y-1">
            {(["quality", "hook", "cover", "persona"] as AnalysisId[]).map((a) => {
              const fixed = a === "quality";
              const unavailable = a === "persona";
              const on = analyses.includes(a);
              return (
                <li key={a}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    disabled={fixed || unavailable}
                    onClick={() => toggle(a)}
                    className="flex w-full items-start gap-2.5 rounded-ctl px-1.5 py-1.5 text-left hover:bg-hover disabled:hover:bg-transparent"
                  >
                    <span
                      className={cn(
                        "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-[4px] border",
                        on ? "border-tally bg-tally text-tally-ink" : "border-line-strong",
                        unavailable && "opacity-40",
                      )}
                    >
                      {on && <Check size={11} strokeWidth={3} />}
                    </span>
                    <span className="min-w-0">
                      <span className={cn("block text-sm", unavailable && "text-ink-faint")}>{ANALYSIS_LABEL[a]}</span>
                      <span className="block text-xs text-ink-faint">
                        {unavailable ? "Opcional: depois da primeira avaliação, simule dentro da revisão com uma IA que você conectar." : ANALYSIS_HINT[a]}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </Dialog>
  );
}
