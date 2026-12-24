import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, Columns3, Copy, FlaskConical, Gem, ScanSearch, Shuffle, Sparkles } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { inputClass } from "@/components/ui/Field";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { ownBestTimes, studyWindows, windowLabel } from "@/services/bestTimes";
import { diffWords } from "@/services/desflopa/diff";
import { FACTOR_LABEL, type Diagnosis, type Factor } from "@/services/desflopa/diagnose";
import { otherFormats } from "@/services/desflopa/formats";
import { secs } from "@/services/desflopa/measure";
import type { Autopsy, AutopsyPatch } from "@/services/repos/autopsies";
import { createContent, PLATFORM_LABEL } from "@/services/repos/content";
import { createExperiment, type Variable } from "@/services/repos/experiments";
import { runReview, startReview } from "@/services/repos/preflight";
import { ConfidencePill, Panel } from "./AutopsyView";

const WEEKDAY = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

const VARIABLE_OF: Partial<Record<Factor, Variable>> = { hook: "hook", pace: "duration", ending: "duration" };

const num = (n: number) => n.toLocaleString("pt-BR");

/** The v1 numbers, written out for the experiment's control note. */
function v1Summary(a: Autopsy): string {
  const m = a.metrics;
  const parts = [
    m.views != null && `${num(m.views)} visualizações`,
    m.avgWatchSeconds != null && `${secs(m.avgWatchSeconds)} de tempo médio`,
    m.completionPct != null && `${num(m.completionPct)}% viram até o fim`,
    m.shares != null && `${num(m.shares)} compartilhamentos`,
    m.saves != null && `${num(m.saves)} salvos`,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "sem números digitados";
}

function ScriptCompare({ before, after }: { before: string; after: string }) {
  const parts = useMemo(() => diffWords(before, after), [before, after]);
  const changed = parts.some((p) => p.kind !== "same");
  if (!changed) return <p className="text-xs text-ink-faint">Sem diferenças entre os dois roteiros ainda.</p>;
  return (
    <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
      <div>
        <p className="mb-1.5 text-xs text-ink-muted">Versão 1 (o que saiu)</p>
        <div className="max-h-[320px] overflow-y-auto rounded-ctl border border-line bg-canvas p-3 text-sm leading-relaxed whitespace-pre-wrap">
          {parts
            .filter((p) => p.kind !== "added")
            .map((p, i) =>
              p.kind === "removed" ? (
                <del key={i} className="rounded-[3px] bg-danger/15 text-ink-muted decoration-danger/70">
                  {p.text}
                </del>
              ) : (
                <span key={i}>{p.text}</span>
              ),
            )}
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-xs text-ink-muted">Versão 2 (o que entra)</p>
        <div className="max-h-[320px] overflow-y-auto rounded-ctl border border-line bg-canvas p-3 text-sm leading-relaxed whitespace-pre-wrap">
          {parts
            .filter((p) => p.kind !== "removed")
            .map((p, i) =>
              p.kind === "added" ? (
                <ins key={i} className="rounded-[3px] bg-tally-soft text-ink no-underline">
                  {p.text}
                </ins>
              ) : (
                <span key={i}>{p.text}</span>
              ),
            )}
        </div>
      </div>
    </div>
  );
}

function NewScript({ a, save }: { a: Autopsy; save: (p: AutopsyPatch) => Promise<void> }) {
  const [text, setText] = useState(a.newScript);
  useEffect(() => setText(a.newScript), [a.newScript]);
  const aiScript = a.ai?.script.trim() ?? "";
  return (
    <Panel title="Roteiro reconstruído">
      <p className="mb-3 text-sm text-ink-muted">A mesma ideia, com as correções no lugar certo. Escreva a versão 2 aqui; as mudanças aparecem marcadas ao lado da versão 1.</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {a.script.trim() && !text.trim() && (
          <Button size="sm" onClick={() => void save({ newScript: a.script })}>
            Começar do roteiro original
          </Button>
        )}
        {aiScript && aiScript !== text.trim() && (
          <Button size="sm" icon={<Sparkles size={13} />} onClick={() => void save({ newScript: aiScript })}>
            Usar o roteiro sugerido pela IA
          </Button>
        )}
      </div>
      <label htmlFor="df-new-script" className="mb-1.5 block text-xs text-ink-muted">
        Versão 2
      </label>
      <textarea
        id="df-new-script"
        value={text}
        rows={7}
        placeholder={a.script.trim() ? "Reescreva aqui, começando pelo gancho." : "Cole a fala da versão 1 em Dados do vídeo (aba Autópsia) para comparar, ou escreva a versão 2 direto aqui."}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text !== a.newScript && void save({ newScript: text })}
        className={cn(inputClass, "h-auto py-2 leading-relaxed")}
      />
      {a.script.trim() && text.trim() && (
        <div className="mt-4">
          <ScriptCompare before={a.script} after={text} />
        </div>
      )}
    </Panel>
  );
}

function BestTime({ a }: { a: Autopsy }) {
  const { session } = useApp();
  const platform = a.platform;
  const own = useQuery({ queryKey: [...qk.desflopa, "best", platform], queryFn: () => ownBestTimes(session, platform!), enabled: !!platform });
  if (!platform) return <p className="text-sm text-ink-muted">Escolha a plataforma em Dados do vídeo (aba Autópsia) para ver os melhores horários.</p>;
  const best = own.data?.best ?? [];
  if (best.length) {
    return (
      <div>
        <p className="text-sm text-ink-muted">Pelos seus próprios posts no {PLATFORM_LABEL[platform]}, os horários que mais renderam:</p>
        <ul className="mt-2 space-y-1 text-sm">
          {best.slice(0, 3).map((b) => (
            <li key={`${b.weekday}-${b.window[0]}`}>
              <span className="font-medium">
                {WEEKDAY[b.weekday]}, {windowLabel(b.window)}
              </span>{" "}
              <span className="text-ink-faint">
                · média de {num(Math.round(b.avgViews))} visualizações em {b.posts} posts
              </span>
            </li>
          ))}
        </ul>
        {a.postedAt && <p className="mt-2 text-xs text-ink-faint">A versão 1 saiu: {a.postedAt}.</p>}
      </div>
    );
  }
  const weekly = studyWindows(platform);
  const days = ([1, 2, 3, 4, 5, 6, 0] as const).filter((d) => weekly[d].length).slice(0, 4);
  return (
    <div>
      <p className="text-sm text-ink-muted">
        Você ainda não tem posts suficientes com números para achar o seu melhor horário. Pelos estudos de 2026 sobre o {PLATFORM_LABEL[platform]} (não pelos seus números):
      </p>
      <ul className="mt-2 space-y-1 text-sm">
        {days.map((d) => (
          <li key={d}>
            <span className="font-medium">{WEEKDAY[d]}</span> <span className="text-ink-muted">· {weekly[d].map(windowLabel).join(", ")}</span>
          </li>
        ))}
      </ul>
      {a.postedAt && <p className="mt-2 text-xs text-ink-faint">A versão 1 saiu: {a.postedAt}.</p>}
    </div>
  );
}

/** "Teste outro formato": the same idea told another way, picked from this video's diagnosis. */
function OtherFormats({ a, d }: { a: Autopsy; d: Diagnosis }) {
  const { session } = useApp();
  const invalidate = useInvalidate();
  const formats = useMemo(
    () => otherFormats({ d, duration: a.measurements?.duration ?? 0, platform: a.platform, metrics: a.metrics, intention: a.intention, title: a.title }),
    [d, a.measurements, a.platform, a.metrics, a.intention, a.title],
  );
  const [pick, setPick] = useState(0);
  const [busy, setBusy] = useState(false);
  const f = formats[Math.min(pick, formats.length - 1)];
  if (!f) return null;
  async function create() {
    if (!f) return;
    setBusy(true);
    try {
      const id = await createContent(session, {
        title: `${a.title} (${f.name.toLocaleLowerCase("pt-BR")})`.slice(0, 200),
        stage: "scripting",
        script: [`Gancho: ${f.hooks[0]}`, "", ...f.beats.map((b, i) => `${i + 1}. ${b}`)].join("\n"),
        notes: `Formato sugerido pela Vacina do Desflopa para "${a.title}".\n${f.why}`,
        tasks: f.tips,
        platforms: a.platform ? [{ platform: a.platform, format: a.platform === "youtube" ? "short" : "" }] : [],
      });
      await invalidate("content");
      toast.ok(`"${f.name}" criado no Production Board`, { label: "Abrir", run: () => navigate({ module: "production", item: id }) });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title="Teste outro formato" aside={<Shuffle size={15} className="text-tally" aria-hidden />}>
      <p className="mb-3 text-sm text-ink-muted">A mesma ideia, contada de outro jeito. Escolhidos pelo que a Autópsia achou neste vídeo.</p>
      <div role="tablist" aria-label="Formatos" className="mb-4 flex flex-wrap gap-1.5">
        {formats.map((x, i) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={i === pick}
            onClick={() => setPick(i)}
            className={cn(
              "inline-flex h-[32px] items-center gap-1.5 rounded-full border px-3 text-sm",
              i === pick ? "border-tally/70 bg-tally-soft font-medium text-ink" : "border-line-strong text-ink-muted hover:text-ink",
            )}
          >
            {i === 0 && <span className="text-[11px] font-semibold text-tally">melhor aposta</span>}
            {x.name}
          </button>
        ))}
      </div>
      <p className="text-[15px] leading-snug font-medium">{f.why}</p>
      <div className="mt-4 grid grid-cols-2 gap-5 max-md:grid-cols-1">
        <div>
          <p className="mb-1.5 text-xs font-semibold text-ink-muted">Como fica</p>
          <ol className="space-y-1.5 text-sm">
            {f.beats.map((b, i) => (
              <li key={b} className="flex gap-2">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-lane text-[11px] font-semibold tabular">{i + 1}</span>
                {b}
              </li>
            ))}
          </ol>
        </div>
        <div className="rounded-[14px] bg-tally-tint p-3">
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-tally">
            <Gem size={13} aria-hidden /> Dicas de ouro
          </p>
          <ul className="space-y-1.5 text-sm">
            {f.tips.map((t) => (
              <li key={t} className="flex gap-2">
                <span className="mt-[8px] h-1.5 w-1.5 shrink-0 rounded-full bg-tally" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="mt-4 mb-1.5 text-xs font-semibold text-ink-muted">Primeiras frases para testar</p>
      <ul className="space-y-1.5">
        {f.hooks.map((h) => (
          <li key={h} className="flex items-center gap-2 rounded-ctl border border-line px-3 py-2 text-sm">
            <span className="min-w-0 flex-1">"{h}"</span>
            <button type="button" aria-label="Copiar a frase" className="text-ink-faint hover:text-ink" onClick={() => void navigator.clipboard.writeText(h).then(() => toast.ok("Frase copiada"))}>
              <Copy size={14} />
            </button>
          </li>
        ))}
      </ul>
      {!a.intention.trim() && <p className="mt-2 text-[11.5px] text-ink-faint">Escreva a intenção do vídeo em "Dados do vídeo" (aba Autópsia) e as frases saem com a sua ideia.</p>}
      <Button className="mt-4" variant="primary" disabled={busy} onClick={() => void create()}>
        Criar "{f.name}" no Production Board
      </Button>
    </Panel>
  );
}

export function Vaccine({ a, d, save }: { a: Autopsy; d: Diagnosis; save: (p: AutopsyPatch) => Promise<void> }) {
  const { session } = useApp();
  const invalidate = useInvalidate();
  const [busy, setBusy] = useState<string | null>(null);
  const distribution = d.verdict === "distribution";
  const fixes = d.causes.filter((c) => c.confidence !== "baixa" || !distribution);
  const firstLine = a.caption.split("\n")[0]?.trim() ?? "";

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const plan = () =>
    run("plan", async () => {
      const tasks = distribution
        ? ["Escolher o novo dia e horário", "Trocar a capa e conferir no Preflight", "Reescrever a primeira linha da legenda"]
        : [...fixes.slice(0, 8).map((c) => c.fix), "Conferir no Raio-X (Creator Preflight) antes de postar"];
      const notes = [
        `Vacina do Desflopa para "${a.title}".`,
        distribution ? "Diagnóstico: o vídeo segura o público; mudar a distribuição, não o vídeo." : `Causas prováveis: ${fixes.map((c) => `${c.title} (confiança ${c.confidence})`).join("; ")}.`,
        a.intention && `Intenção: ${a.intention}`,
      ]
        .filter(Boolean)
        .join("\n");
      const id = await createContent(session, {
        title: `${a.title}${distribution ? " (repost)" : " (versão 2)"}`.slice(0, 200),
        stage: distribution ? "ready" : a.newScript.trim() ? "recording" : "scripting",
        script: a.newScript.trim() || a.script,
        notes,
        tasks,
        platforms: a.platform ? [{ platform: a.platform, format: a.platform === "youtube" && (a.measurements?.duration ?? 0) <= 180 ? "short" : "" }] : [],
      });
      await save({ contentId: id });
      await invalidate("content");
      toast.ok("Plano criado no Production Board", { label: "Abrir", run: () => navigate({ module: "production", item: id }) });
    });

  const xray = () =>
    run("xray", async () => {
      if (!a.contentId || !a.platform) return;
      const id = await startReview(session, { subjectType: "content", subjectId: a.contentId, platform: a.platform });
      await runReview(session, id);
      await invalidate("preflight", "content");
      navigate({ module: "preflight", item: id });
    });

  const experiment = () =>
    run("exp", async () => {
      const top = d.causes[0];
      const metrics = ["Visualizações", "Tempo médio assistido (s)", "Retenção média (%)"];
      const id = await createExperiment(session, {
        title: `${a.title}: versão 1 × versão 2`.slice(0, 200),
        variable: distribution ? "time" : (top && VARIABLE_OF[top.factor]) || "other",
        variableNote: distribution ? "Mesmo vídeo, outro dia, horário, capa e legenda." : top ? `Correção principal: ${top.title}.` : "",
        hypothesis: distribution
          ? "O mesmo vídeo, com outro horário, outra capa e outra primeira linha, alcança mais gente."
          : top
            ? `Corrigir "${top.title.toLocaleLowerCase("pt-BR")}" faz mais gente ficar no vídeo.`
            : "A versão 2 segura mais o público que a versão 1.",
        platform: a.platform,
        controlNote: `Versão 1: ${a.videoName}${a.postedAt ? `, postada ${a.postedAt}` : ""}. Números da versão 1: ${v1Summary(a)}.`,
        variantContentId: a.contentId,
        metrics,
        successCriteria: "Tempo médio assistido maior na versão 2, comparando a mesma idade do post.",
      });
      await save({ experimentId: id });
      await invalidate("experiments");
      toast.ok("Comparação criada em Experiments", { label: "Abrir", run: () => navigate({ module: "experiments", item: id }) });
    });

  return (
    <>
      <section className={cn("rounded-[22px] p-6 max-md:p-5", distribution ? "bg-ok/15" : "bg-raised")}>
        <span className={cn("text-xs font-semibold", distribution ? "text-ok" : "text-tally")}>Vacina</span>
        <h2 className="condensed mt-2 text-[26px] leading-[1.12] font-semibold tracking-[-0.02em] max-md:text-[22px]">
          {distribution ? "Não refaça o vídeo: mude como ele chega às pessoas." : "Refaça o mesmo conteúdo, imunizado."}
        </h2>
        <p className="mt-2 max-w-[640px] text-sm leading-relaxed text-ink-muted">
          {distribution
            ? "Dia e horário pelos seus melhores resultados, uma capa conferida no Preflight e uma primeira linha de legenda nova. Depois, compare as duas postagens."
            : "Corrija primeiro o que tem mais evidência. A ideia continua a mesma; muda a forma. A Vacina não promete visualizações: ela tira do caminho o que provavelmente fez o público sair."}
        </p>
      </section>

      {!distribution && (
        <Panel title="O que mudar, na ordem">
          {fixes.length ? (
            <ol className="space-y-3">
              {fixes.map((c, i) => (
                <li key={c.id} className="flex gap-3">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-tally-soft text-xs font-semibold text-tally tabular">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-ink-muted">{FACTOR_LABEL[c.factor]}</span>
                      <ConfidencePill c={c.confidence} />
                    </div>
                    <p className="mt-1 text-sm font-medium">{c.fix}</p>
                    <p className="text-xs text-ink-faint">Por quê: {c.title.toLocaleLowerCase("pt-BR")}.</p>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-ink-muted">As medições não apontaram nada para corrigir. Envie o print dos resultados na aba Autópsia para um diagnóstico completo.</p>
          )}
        </Panel>
      )}

      {distribution && (
        <div className="grid grid-cols-2 gap-5 max-md:grid-cols-1">
          <Panel title="Dia e horário">
            <CalendarClock size={16} className="mb-2 text-tally" aria-hidden />
            <BestTime a={a} />
          </Panel>
          <Panel title="Primeira linha da legenda">
            {firstLine && (
              <p className="text-sm text-ink-muted">
                Antes: <span className="text-ink">"{firstLine}"</span>
              </p>
            )}
            {a.ai?.captionLine ? (
              <p className="mt-2 text-sm">
                Sugestão da IA: <span className="font-medium">"{a.ai.captionLine}"</span>
              </p>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">
                A primeira linha aparece antes do "mais": diga em poucas palavras o que a pessoa ganha ou a pergunta que o vídeo responde. A leitura com IA (aba Autópsia) sugere uma.
              </p>
            )}
          </Panel>
        </div>
      )}

      <OtherFormats a={a} d={d} />

      {!distribution && <NewScript a={a} save={save} />}

      {d.distributionNotes.length > 0 && (
        <Panel title="Sobre a distribuição">
          <ul className="space-y-1.5 text-sm text-ink-muted">
            {d.distributionNotes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="Próximos passos">
        <ol className="space-y-4">
          <li className="flex gap-3 max-md:flex-col">
            <Columns3 size={16} className="mt-0.5 shrink-0 text-tally" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{distribution ? "Repost no Production Board" : "Plano de gravação no Production Board"}</p>
              <p className="text-xs text-ink-muted">
                {distribution ? "Um conteúdo pronto com as tarefas: horário, capa e legenda." : "Um conteúdo com o roteiro novo e uma tarefa para cada correção."}
              </p>
            </div>
            {a.contentId ? (
              <Button size="sm" onClick={() => navigate({ module: "production", item: a.contentId! })}>
                Abrir no Production Board
              </Button>
            ) : (
              <Button size="sm" variant="primary" disabled={busy === "plan"} onClick={() => void plan()}>
                {distribution ? "Criar o repost" : "Criar plano de gravação"}
              </Button>
            )}
          </li>
          <li className="flex gap-3 max-md:flex-col">
            <ScanSearch size={16} className="mt-0.5 shrink-0 text-tally" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Raio-X antes de postar</p>
              <p className="text-xs text-ink-muted">
                {distribution ? "O Creator Preflight confere a capa (contraste, rosto, texto legível no celular) e o gancho." : "O Creator Preflight confere o roteiro novo, o gancho e a capa antes de você postar."}
                {!a.contentId && " Crie o plano primeiro."}
                {a.contentId && !a.platform && " Escolha a plataforma na aba Autópsia."}
              </p>
            </div>
            <Button size="sm" disabled={!a.contentId || !a.platform || busy === "xray"} onClick={() => void xray()}>
              Conferir no Preflight
            </Button>
          </li>
          <li className="flex gap-3 max-md:flex-col">
            <FlaskConical size={16} className="mt-0.5 shrink-0 text-tally" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Comparar a versão 1 com a 2</p>
              <p className="text-xs text-ink-muted">Um experimento em Experiments com os números da versão 1 guardados. Quando a versão 2 sair, registre os números dela lá.</p>
            </div>
            {a.experimentId ? (
              <Button size="sm" onClick={() => navigate({ module: "experiments", item: a.experimentId! })}>
                Abrir em Experiments
              </Button>
            ) : (
              <Button size="sm" disabled={busy === "exp"} onClick={() => void experiment()}>
                Criar comparação
              </Button>
            )}
          </li>
        </ol>
      </Panel>

    </>
  );
}
