import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, ChevronDown, Film, ImagePlus, Pencil, Play, Sparkles, Trash2, Trophy } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { PlatformMark } from "@/components/ui/Glyph";
import { Input, Label, inputClass } from "@/components/ui/Field";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { AiAction } from "@/modules/ai/AiAction";
import { AI_APPS } from "@/modules/ai/AppBridge";
import { openExternal } from "@/services/native";
import { autopsyTask } from "@/services/ai/tasks";
import { formatRetention, parseRetention, parseTime, type RetentionPoint } from "@/services/desflopa/curve";
import { diagnose, FACTOR_LABEL, whatChanged, type Cause, type Confidence, type Diagnosis, type HitVideo, type NumberReading, type PlatformMetrics } from "@/services/desflopa/diagnose";
import { clock, type Measurements } from "@/services/desflopa/measure";
import { deleteAutopsy, getAutopsy, listHits, restoreAutopsy, updateAutopsy, type Autopsy, type AutopsyPatch } from "@/services/repos/autopsies";
import { PLATFORM_LABEL, PLATFORMS, type Platform } from "@/services/repos/content";
import { getProfile } from "@/services/repos/profile";
import { CurveReader } from "./CurveReader";
import { ReadingCard, useVideoReader } from "./Desflopa";
import { rememberVideo, useVideoUrl } from "./files";
import { AVG_NAME, HowTo } from "./HowTo";
import { PrintDrop } from "./PrintDrop";
import { Timeline } from "./Timeline";
import { Vaccine } from "./Vaccine";

export function ConfidencePill({ c }: { c: Confidence }) {
  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center rounded-full px-2 text-[11.5px] font-semibold whitespace-nowrap",
        c === "alta" ? "bg-tally text-tally-ink" : c === "média" ? "bg-tally-soft text-tally" : "border border-line-strong text-ink-muted",
      )}
    >
      confiança {c}
    </span>
  );
}

export function Panel({ title, children, className, aside }: { title?: string; children: ReactNode; className?: string; aside?: ReactNode }) {
  return (
    <section className={cn("rounded-[20px] border border-line bg-raised p-5 max-md:p-4", className)}>
      {title && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="condensed text-[16px] font-semibold">{title}</h2>
          {aside && <div className="ml-auto">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

function previewAt(m: Measurements | null, t: number): string | null {
  if (!m?.previews.length) return null;
  let best = m.previews[0]!;
  for (const p of m.previews) if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
  return best.src;
}

function Verdict({ d, a, onVaccine }: { d: Diagnosis; a: Autopsy; onVaccine: () => void }) {
  const top = d.causes[0];
  const partial = d.partial;
  if (d.verdict === "distribution") {
    return (
      <section className="rounded-[22px] bg-ok/15 p-6 max-md:p-5">
        <span className="text-xs font-semibold text-ok">Diagnóstico</span>
        <h2 className="condensed mt-2 text-[28px] leading-[1.12] font-semibold tracking-[-0.02em] max-md:text-[23px]">Seu vídeo está bom. O problema provável foi a distribuição.</h2>
        <p className="mt-2 max-w-[640px] text-sm leading-relaxed text-ink-muted">
          {a.retention.length >= 2 ? "A retenção se mantém" : "As pessoas assistem boa parte do vídeo"} e nada nas medições aponta uma falha forte. Refazer o vídeo não é o
          caminho: a Vacina sugere outro horário, outra capa, outra primeira frase e outro formato para a mesma ideia.
        </p>
        <Button variant="primary" className="mt-4" onClick={onVaccine}>
          Ver a Vacina
        </Button>
      </section>
    );
  }
  return (
    <section className="rounded-[22px] bg-tally p-6 text-tally-ink max-md:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold tracking-wide">Do que esse vídeo morreu?</span>
        {partial && <span className="rounded-full bg-tally-ink/10 px-2 py-0.5 text-[11px] font-semibold">falta o print</span>}
      </div>
      {top ? (
        <>
          <p className="mt-3 text-sm font-semibold text-tally-ink/75">
            Causa provável n.º 1 · confiança {top.confidence}
          </p>
          <h2 className="condensed mt-1 text-[30px] leading-[1.1] font-semibold tracking-[-0.02em] max-md:text-[24px]">{top.title}</h2>
          <p className="mt-2 max-w-[640px] text-[15px] leading-relaxed text-tally-ink/80">{top.evidence[0]}</p>
          {d.causes.length > 1 && <p className="mt-2 text-sm text-tally-ink/70">e mais {d.causes.length - 1} {d.causes.length === 2 ? "causa provável" : "causas prováveis"} abaixo.</p>}
        </>
      ) : (
        <>
          <h2 className="condensed mt-3 text-[26px] leading-[1.12] font-semibold tracking-[-0.02em]">Nenhuma falha relevante nas medições.</h2>
          <p className="mt-2 max-w-[640px] text-sm text-tally-ink/80">
            {partial ? "Sem o print dos resultados não dá para dizer se foi o vídeo ou a distribuição. Envie o print logo abaixo." : "Veja abaixo o que não foi avaliado."}
          </p>
        </>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={onVaccine} className="inline-flex min-h-[42px] items-center gap-2 rounded-[13px] bg-tally-ink px-4 text-sm font-semibold text-tally">
          Ver a Vacina
        </button>
      </div>
    </section>
  );
}

const TONE: Record<NumberReading["tone"], { dot: string; word: string }> = {
  good: { dot: "bg-ok", word: "bom" },
  neutral: { dot: "bg-ink-faint", word: "na média" },
  bad: { dot: "bg-danger", word: "fraco" },
};

/** What the platform's numbers say, one line each, with a plain-word tone (never colour alone). */
function NumbersPanel({ numbers }: { numbers: NumberReading[] }) {
  return (
    <Panel title="O que os números dizem">
      <ul className="grid grid-cols-2 gap-3 max-md:grid-cols-1">
        {numbers.map((n) => (
          <li key={n.label} className="rounded-[14px] border border-line p-3">
            <div className="flex items-baseline gap-2">
              <span className="text-xs text-ink-muted">{n.label}</span>
              <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-ink-muted">
                <span className={cn("h-2 w-2 rounded-full", TONE[n.tone].dot)} aria-hidden />
                {TONE[n.tone].word}
              </span>
            </div>
            <p className="condensed mt-0.5 text-[22px] leading-tight font-semibold tabular">{n.value}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{n.detail}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** The autopsy's name in the header, renamed in place. */
function TitleEditor({ title, onSave }: { title: string; onSave: (t: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(title);
  useEffect(() => setText(title), [title]);
  const done = () => {
    const t = text.trim();
    setEditing(false);
    if (t && t !== title) onSave(t);
    else setText(title);
  };
  if (editing) {
    return (
      <form
        className="flex min-w-0 flex-1 items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          done();
        }}
      >
        <Input
          aria-label="Nome do vídeo"
          value={text}
          autoFocus
          maxLength={120}
          onChange={(e) => setText(e.target.value)}
          onBlur={done}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setText(title);
              setEditing(false);
            }
          }}
          className="h-8 min-w-0 flex-1 text-[15px] font-semibold"
        />
        <IconButton label="Salvar o nome" type="submit">
          <Check size={15} />
        </IconButton>
      </form>
    );
  }
  return (
    <button type="button" onClick={() => setEditing(true)} className="group flex min-w-0 flex-1 items-center gap-2 text-left" title="Renomear">
      <h1 className="condensed min-w-0 truncate text-[17px] font-semibold">{title}</h1>
      <Pencil size={13} className="shrink-0 text-ink-faint group-hover:text-ink" aria-hidden />
      <span className="sr-only">Renomear</span>
    </button>
  );
}

function CauseCard({ c, rank, m, onSeek }: { c: Cause; rank: number; m: Measurements | null; onSeek: ((t: number) => void) | null }) {
  const thumb = c.at ? previewAt(m, c.at.from + 0.3) : null;
  return (
    <li className="flex gap-4 rounded-[18px] border border-line bg-raised p-4 max-md:flex-col max-md:gap-3">
      {thumb && (
        <div className="relative shrink-0 max-md:w-full">
          <img src={thumb} alt={`Quadro em ${clock(c.at!.from)}`} className="h-[120px] w-[68px] rounded-[10px] object-cover max-md:h-[140px] max-md:w-auto" />
          <span className="absolute bottom-1 left-1 rounded bg-canvas/80 px-1 text-[10.5px] tabular">{clock(c.at!.from)}</span>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-ink-faint tabular">n.º {rank}</span>
          <span className="text-xs text-ink-muted">{FACTOR_LABEL[c.factor]}</span>
          {c.source === "ai" && <span className="rounded-full border border-line-strong px-1.5 text-[10.5px] text-ink-muted">IA</span>}
          <span className="ml-auto">
            <ConfidencePill c={c.confidence} />
          </span>
        </div>
        <h3 className="mt-1 text-[15px] font-semibold">{c.title}</h3>
        <ul className="mt-1.5 space-y-1 text-sm text-ink-muted">
          {c.evidence.map((e, i) => (
            <li key={i} className="flex gap-2">
              <span className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-ink-faint" aria-hidden />
              {e}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-ink-faint">
          <span className="font-medium text-ink-muted">Por que importa:</span> {c.why}
        </p>
        {c.at && onSeek && (
          <Button size="sm" variant="ghost" className="mt-2 -ml-2" icon={<Play size={12} />} onClick={() => onSeek(c.at!.from)}>
            Ver em {clock(c.at.from)}
          </Button>
        )}
      </div>
    </li>
  );
}

/** Turns what the person typed into a number: "1.234" for counts, "0:24" or "8,6 s" for seconds. */
function readNumber(text: string, seconds?: boolean): number | undefined {
  if (!text.trim()) return undefined;
  if (seconds) return parseTime(text) ?? undefined;
  const clean = text.replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, "");
  return clean ? Number(clean) : undefined;
}

function NumberField({ id, label, value, onSave, suffix, seconds, hint }: { id: string; label: string; value: number | undefined; onSave: (v: number | undefined) => void; suffix?: string; seconds?: boolean; hint?: string }) {
  const [text, setText] = useState(value == null ? "" : String(value).replace(".", ","));
  useEffect(() => setText(value == null ? "" : String(value).replace(".", ",")), [value]);
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          inputMode="decimal"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={seconds ? "ex.: 8,6 ou 0:24" : undefined}
          onBlur={() => {
            const n = readNumber(text, seconds);
            if (n !== value && (n === undefined || Number.isFinite(n))) onSave(n);
          }}
          className={suffix ? "pr-8" : undefined}
        />
        {suffix && <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-ink-faint">{suffix}</span>}
      </div>
      {hint && <p className="mt-1 text-[11.5px] text-ink-faint">{hint}</p>}
    </div>
  );
}

function TextField({ id, label, value, onSave, rows, placeholder }: { id: string; label: string; value: string; onSave: (v: string) => void; rows?: number; placeholder?: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const common = { id, value: text, placeholder, onChange: (e: { target: { value: string } }) => setText(e.target.value), onBlur: () => text !== value && onSave(text) };
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      {rows ? <textarea {...common} rows={rows} className={cn(inputClass, "h-auto py-2 leading-relaxed")} /> : <Input {...common} />}
    </div>
  );
}

function RetentionField({
  points,
  duration,
  onSave,
  idPrefix,
  main,
  reading: readingProp,
  onReading,
  onHelp,
}: {
  points: RetentionPoint[];
  duration: number;
  onSave: (p: RetentionPoint[]) => void;
  idPrefix: string;
  /** The autopsy's own curve: "Ler do print" is the main button. */
  main?: boolean;
  reading?: boolean;
  onReading?: (v: boolean) => void;
  onHelp?: () => void;
}) {
  const [text, setText] = useState(formatRetention(points));
  const [bad, setBad] = useState<string[]>([]);
  const [readingOwn, setReadingOwn] = useState(false);
  const [typing, setTyping] = useState(false);
  const reading = readingProp ?? readingOwn;
  const setReading = onReading ?? setReadingOwn;
  useEffect(() => setText(formatRetention(points)), [points]);
  const empty = points.length < 2 && !typing;
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <label htmlFor={`${idPrefix}-ret`} className="text-xs text-ink-muted">
          {empty ? "Curva de retenção (o gráfico de quem continua assistindo)" : "Curva de retenção: um ponto por linha (tempo e % ainda assistindo)"}
        </label>
        {!empty && (
          <Button size="sm" className="ml-auto" icon={<ImagePlus size={13} />} onClick={() => setReading(true)}>
            Ler do print
          </Button>
        )}
      </div>
      {empty ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant={main ? "primary" : "secondary"} icon={<ImagePlus size={14} />} onClick={() => setReading(true)}>
            Ler do print
          </Button>
          <Button variant="ghost" onClick={() => setTyping(true)}>
            Digitar os pontos
          </Button>
          {onHelp && (
            <button type="button" onClick={onHelp} className="text-xs text-ink-muted underline underline-offset-2 hover:text-ink">
              Onde acho esse gráfico?
            </button>
          )}
        </div>
      ) : (
        <>
          <textarea
            id={`${idPrefix}-ret`}
            value={text}
            rows={5}
            autoFocus={typing && points.length < 2}
            placeholder={"0:00 100%\n0:03 70%\n0:04 55%\n0:15 40%"}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => {
              const r = parseRetention(text);
              setBad(r.bad);
              onSave(r.points);
            }}
            className={cn(inputClass, "h-auto py-2 font-mono text-[13px] leading-relaxed")}
          />
          <p className="mt-1 text-[11.5px] text-ink-faint">Se o print não estiver legível, digite o que você vê: "caiu forte em 0:04" vira "0:04 55%".</p>
        </>
      )}
      {bad.length > 0 && <p className="mt-1 text-xs text-danger">Não entendi: {bad.slice(0, 3).join(" · ")}</p>}
      <CurveReader open={reading} onClose={() => setReading(false)} duration={duration} onDone={(p) => onSave(p)} />
    </div>
  );
}

function MetricsFields({ m, onSave, prefix, part, platform }: { m: PlatformMetrics; onSave: (m: PlatformMetrics) => void; prefix: string; part: "essential" | "more" | "short"; platform?: Platform | null }) {
  const set = (k: keyof Omit<PlatformMetrics, "sources">) => (v: number | undefined) => onSave({ ...m, [k]: v });
  const setSrc = (k: keyof NonNullable<PlatformMetrics["sources"]>) => (v: number | undefined) => onSave({ ...m, sources: { ...m.sources, [k]: v } });
  const avgHint = platform && AVG_NAME[platform] !== "Tempo médio assistido" ? `No ${PLATFORM_LABEL[platform]}: ${AVG_NAME[platform]}.` : undefined;
  if (part !== "more") {
    return (
      <div className={cn("grid gap-3", part === "short" ? "grid-cols-3 max-md:grid-cols-2" : "grid-cols-2")}>
        <NumberField id={`${prefix}-views`} label="Visualizações" value={m.views} onSave={set("views")} />
        <NumberField id={`${prefix}-avg`} label="Tempo médio assistido" value={m.avgWatchSeconds} onSave={set("avgWatchSeconds")} suffix="s" seconds hint={avgHint} />
        {part === "short" && <NumberField id={`${prefix}-full`} label="Viram até o fim" value={m.completionPct} onSave={set("completionPct")} suffix="%" />}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-4 gap-3 max-md:grid-cols-2">
        <NumberField id={`${prefix}-full`} label="Viram até o fim" value={m.completionPct} onSave={set("completionPct")} suffix="%" />
        <NumberField id={`${prefix}-likes`} label="Curtidas" value={m.likes} onSave={set("likes")} />
        <NumberField id={`${prefix}-comments`} label="Comentários" value={m.comments} onSave={set("comments")} />
        <NumberField id={`${prefix}-shares`} label="Compartilhamentos" value={m.shares} onSave={set("shares")} />
        <NumberField id={`${prefix}-saves`} label="Salvos" value={m.saves} onSave={set("saves")} />
      </div>
      <div>
        <p className="mb-1.5 text-xs text-ink-muted">De onde vieram as visualizações (%), se a plataforma mostrar</p>
        <div className="grid grid-cols-4 gap-3 max-md:grid-cols-2">
          <NumberField id={`${prefix}-fyp`} label="Para Você" value={m.sources?.fyp} onSave={setSrc("fyp")} suffix="%" />
          <NumberField id={`${prefix}-profile`} label="Perfil" value={m.sources?.profile} onSave={setSrc("profile")} suffix="%" />
          <NumberField id={`${prefix}-following`} label="Seguidores" value={m.sources?.following} onSave={setSrc("following")} suffix="%" />
          <NumberField id={`${prefix}-search`} label="Busca" value={m.sources?.search} onSave={setSrc("search")} suffix="%" />
        </div>
      </div>
    </div>
  );
}

function Fold({ title, hint, open, children }: { title: string; hint?: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group rounded-[20px] border border-line bg-raised">
      <summary className="flex cursor-pointer list-none items-center gap-2 p-5 max-md:p-4 [&::-webkit-details-marker]:hidden">
        <span className="condensed text-[16px] font-semibold">{title}</span>
        {hint && <span className="text-xs text-ink-faint max-md:hidden">{hint}</span>}
        <ChevronDown size={16} className="ml-auto text-ink-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-4 px-5 pb-5 max-md:px-4 max-md:pb-4">{children}</div>
    </details>
  );
}

function HitPanel({ a, save }: { a: Autopsy; save: (p: AutopsyPatch) => Promise<void> }) {
  const { session } = useApp();
  const input = useRef<HTMLInputElement>(null);
  const reader = useVideoReader();
  const hits = useQuery({ queryKey: [...qk.desflopa, "hits", a.id], queryFn: () => listHits(session, a.id), enabled: !a.hit });
  const hit = a.hit;
  async function pick(file: File) {
    try {
      const measurements = await reader.read(file);
      await save({ hit: { name: file.name, measurements, metrics: {}, retention: [] } });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) toast.error(errorMessage(e));
    }
  }
  const setHit = (patch: Partial<HitVideo>) => hit && save({ hit: { ...hit, ...patch } });
  return (
    <Fold title="Régua pessoal" hint="um vídeo seu que deu certo, para comparar" open={!!hit}>
      <p className="text-sm text-ink-muted">
        Comparar com um acerto seu é mais preciso que qualquer regra geral: "no seu hit você corta a cada 1,4 s; aqui, a cada 3,9 s". O vídeo é lido aqui no aparelho, como o
        outro.
      </p>
      {reader.state && <ReadingCard state={reader.state} onCancel={reader.cancel} />}
      {hit ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm">
            <Trophy size={15} className="text-tally" aria-hidden />
            <span className="min-w-0 flex-1 truncate font-medium">{hit.name}</span>
            <Button size="sm" variant="ghost" onClick={() => input.current?.click()}>
              Trocar
            </Button>
            <Button size="sm" variant="danger" onClick={() => void save({ hit: null })}>
              Tirar
            </Button>
          </div>
          <MetricsFields m={hit.metrics} onSave={(metrics) => void setHit({ metrics })} prefix="hit" part="short" />
          <RetentionField idPrefix="hit" points={hit.retention} duration={hit.measurements?.duration ?? 60} onSave={(retention) => void setHit({ retention })} />
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button icon={<Film size={14} />} disabled={!!reader.state} onClick={() => input.current?.click()}>
            Escolher o vídeo que deu certo
          </Button>
          {(hits.data ?? []).slice(0, 3).map((h) => (
            <Button key={h.name} variant="ghost" icon={<Trophy size={13} />} onClick={() => void save({ hit: h })}>
              Usar {h.name}
            </Button>
          ))}
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void pick(f);
        }}
      />
    </Fold>
  );
}

const TRANSCRIBE_PROMPT =
  "Transcreva a fala deste vídeo em português, palavra por palavra, do jeito que foi dito. Uma frase por linha, com o tempo no começo (0:00). Sem comentários, sem resumo.";

/** No script typed? The AI app the person already uses transcribes the video they attach. */
function Transcribe({ a, save }: { a: Autopsy; save: (p: AutopsyPatch) => Promise<void> }) {
  const [text, setText] = useState("");
  return (
    <div className="rounded-ctl border border-line p-3">
      <p className="text-sm font-semibold">Sem o texto da fala? A sua IA transcreve</p>
      <ol className="mt-2 space-y-2 text-sm text-ink-muted">
        <li>
          1.{" "}
          <button type="button" className="text-ink underline underline-offset-2" onClick={() => void navigator.clipboard.writeText(TRANSCRIBE_PROMPT).then(() => toast.ok("Pedido copiado"))}>
            Copie o pedido de transcrição
          </button>
          .
        </li>
        <li>
          2. Abra a sua IA, cole o pedido e anexe o vídeo{" "}
          {AI_APPS.filter((x) => x.id === "gemini" || x.id === "chatgpt").map((x, i) => (
            <span key={x.id}>
              {i > 0 && " ou "}
              <button type="button" className="text-ink underline underline-offset-2" onClick={() => openExternal(x.url)}>
                {x.name}
              </button>
            </span>
          ))}
          . O vídeo vai para a IA que você escolheu, não para o IMUNIXX.
        </li>
        <li>3. Cole a transcrição aqui:</li>
      </ol>
      <textarea
        aria-label="Transcrição"
        value={text}
        rows={3}
        onChange={(e) => setText(e.target.value)}
        className={cn(inputClass, "mt-2 h-auto py-2 text-[13px] leading-relaxed")}
      />
      <Button
        size="sm"
        className="mt-2"
        disabled={text.trim().length < 20}
        onClick={() => {
          void save({ script: text.trim() }).then(() => toast.ok(a.script.trim() ? "Fala trocada pela transcrição" : "Fala guardada na Autópsia"));
          setText("");
        }}
      >
        Usar como a fala do vídeo
      </Button>
    </div>
  );
}

function AiPanel({ a, d, save }: { a: Autopsy; d: Diagnosis; save: (p: AutopsyPatch) => Promise<void> }) {
  const { session } = useApp();
  const findings = d.causes.filter((c) => c.source === "objective").map((c) => `${c.title}: ${c.evidence[0] ?? ""}`);
  return (
    <Fold title="Ler o roteiro com IA" hint="opcional" open={!!a.ai}>
      <p className="text-sm text-ink-muted">
        A IA lê o que é dito (roteiro, compreensão, call to action, "estético demais") contra os pontos onde o público saiu, e reescreve o roteiro na sua voz. Só vai texto: a
        fala, a legenda, as quedas e as medições. O vídeo e os prints não saem do aparelho.
      </p>
      {a.ai && (
        <p className="text-xs text-ink-faint">
          Última leitura: {a.ai.model}, {new Date(a.ai.at).toLocaleString("pt-BR")}. As causas da IA aparecem na lista com a marca "IA".
        </p>
      )}
      <AiAction
        taskKey={["desflopa", a.id, a.updatedAt]}
        build={async () =>
          autopsyTask(
            {
              title: a.title,
              platform: a.platform,
              intention: a.intention,
              duration: a.measurements?.duration ?? 0,
              script: a.script,
              caption: a.caption,
              drops: d.drops,
              findings,
              verdict: d.verdict,
            },
            await getProfile(session),
          )
        }
        label={a.ai ? "Ler de novo com IA" : "Ler o roteiro com IA"}
        disabled={a.script.trim().length < 20 ? "A IA precisa do texto da fala: cole em Dados do vídeo ou peça a transcrição abaixo." : undefined}
        onResult={async (r, _model, provider) => {
          await save({ ai: { ...r, provider, at: Date.now() } });
          toast.ok("Leitura da IA adicionada à Autópsia");
        }}
      />
      {a.script.trim().length < 20 && <Transcribe a={a} save={save} />}
    </Fold>
  );
}

export function AutopsyView({ id }: { id: string }) {
  const { session } = useApp();
  const invalidate = useInvalidate();
  const q = useQuery({ queryKey: [...qk.desflopa, "one", id], queryFn: () => getAutopsy(session, id) });
  const [tab, setTab] = useState<"autopsy" | "vaccine">("autopsy");
  const videoUrl = useVideoUrl(id);
  const video = useRef<HTMLVideoElement>(null);
  const reopen = useRef<HTMLInputElement>(null);
  const [current, setCurrent] = useState<number | null>(null);
  const a = q.data;
  // Where "Dados do vídeo" sits is decided once, so it does not jump away
  // while the person is filling it in.
  const dataFirst = useRef<boolean | null>(null);
  if (a && dataFirst.current === null) dataFirst.current = a.retention.length < 2 && !a.metrics.views;
  const d = useMemo(() => (a ? diagnose({ measurements: a.measurements, retention: a.retention, metrics: a.metrics, script: a.script, hit: a.hit, ai: a.ai }) : null), [a]);
  const [help, setHelp] = useState(false);
  const [pick, setPick] = useState(0);
  // After the person adds data, say what it changed: the numbers must visibly count.
  const before = useRef<Diagnosis | null>(null);
  // An action that already says what it did (the AI reading) gets the banner, not a second toast.
  const quiet = useRef(false);
  const [change, setChange] = useState<string | null>(null);
  useEffect(() => {
    if (!before.current || !d) return;
    const text = whatChanged(before.current, d);
    before.current = null;
    if (!text) return;
    setChange(text);
    if (!quiet.current) toast.ok(text);
    quiet.current = false;
  }, [d]);

  async function save(patch: AutopsyPatch) {
    try {
      if (patch.retention || patch.metrics || patch.hit !== undefined || patch.ai || patch.script !== undefined) {
        before.current = d;
        quiet.current = !!patch.ai;
      }
      await updateAutopsy(session, id, patch);
      await invalidate("desflopa");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }
  async function remove() {
    await deleteAutopsy(session, id);
    await invalidate("desflopa");
    navigate({ module: "desflopa" });
    toast.ok("Autópsia apagada", {
      label: "Desfazer",
      run: () => void restoreAutopsy(session, id).then(() => invalidate("desflopa")),
    });
  }
  const seek = videoUrl
    ? (t: number) => {
        const v = video.current;
        if (!v) return;
        v.currentTime = t;
        v.scrollIntoView({ block: "nearest", behavior: "smooth" });
        void v.play().catch(() => {});
      }
    : null;

  if (q.isLoading) return null;
  if (!a || !d) {
    return (
      <div className="p-8 text-sm text-ink-muted">
        Essa Autópsia não existe mais.{" "}
        <button type="button" className="underline" onClick={() => navigate({ module: "desflopa" })}>
          Voltar
        </button>
      </div>
    );
  }
  const m = a.measurements;
  const needsData = dataFirst.current === true;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-5 py-2 max-md:px-4">
        <IconButton label="Todas as Autópsias" onClick={() => navigate({ module: "desflopa" })}>
          <ArrowLeft size={15} />
        </IconButton>
        <TitleEditor title={a.title} onSave={(title) => void save({ title })} />
        <div role="tablist" aria-label="Áreas do Desflopa" className="flex rounded-ctl border border-line p-0.5 max-md:order-last max-md:w-full">
          {(
            [
              ["autopsy", "Autópsia"],
              ["vaccine", "Vacina"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={cn("h-[28px] flex-1 rounded-[5px] px-4 text-sm", tab === k ? "bg-active font-medium text-ink" : "text-ink-muted hover:text-ink")}
            >
              {label}
            </button>
          ))}
        </div>
        <IconButton label="Apagar esta Autópsia" onClick={() => void remove()} className="hover:text-danger">
          <Trash2 size={15} />
        </IconButton>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[980px] space-y-5 px-6 py-6 max-md:px-4">
          {tab === "vaccine" ? (
            <Vaccine a={a} d={d} save={save} />
          ) : (
            <>
              {change && (
                <p className="flex items-center gap-2 rounded-ctl bg-tally-tint px-3 py-2 text-sm animate-pop" role="status">
                  <Sparkles size={15} className="shrink-0 text-tally" aria-hidden />
                  <span className="min-w-0 flex-1">{change}</span>
                  <button type="button" className="text-xs text-ink-muted hover:text-ink" onClick={() => setChange(null)}>
                    Ok
                  </button>
                </p>
              )}
              <Verdict d={d} a={a} onVaccine={() => setTab("vaccine")} />

              {needsData && (
                <Panel title={d.partial ? "Próximo passo: o print dos resultados" : "Os resultados do vídeo"}>
                  <PrintDrop a={a} save={save} onHelp={() => setHelp(true)} big pick={needsData ? pick : 0} />
                </Panel>
              )}

              {d.numbers.length > 0 && <NumbersPanel numbers={d.numbers} />}

              <Panel
                title={a.retention.length >= 2 ? "Onde o público desistiu" : "O vídeo, segundo a segundo"}
                aside={
                  !videoUrl && (
                    <Button size="sm" variant="ghost" icon={<Play size={12} />} onClick={() => reopen.current?.click()}>
                      Abrir o vídeo para assistir
                    </Button>
                  )
                }
              >
                <div className={cn("grid gap-5", videoUrl && "grid-cols-[minmax(0,1fr)_200px] max-md:grid-cols-1")}>
                  <div className="min-w-0">
                    {m?.imageNote && (
                      <p className="mb-3 rounded-ctl bg-lane px-3 py-2 text-xs leading-relaxed text-ink-muted">
                        A imagem deste vídeo não abriu neste aparelho, então a Autópsia usou o som, a curva e os números. Gancho, cortes, luz e final ficaram de fora desta vez.
                      </p>
                    )}
                    {m && (
                      <Timeline
                        duration={m.duration}
                        points={a.retention}
                        drops={d.drops}
                        cuts={d.frames?.cuts ?? []}
                        silences={[...(d.audio && d.audio.startSilence > 0 ? [{ from: 0, to: d.audio.startSilence }] : []), ...(d.audio?.silences ?? [])]}
                        still={d.frames?.still ?? []}
                        current={current}
                        onSeek={seek ?? undefined}
                      />
                    )}
                    {a.retention.length < 2 && <p className="mt-3 text-xs text-ink-faint">Com o print do gráfico de retenção, as quedas aparecem aqui, no segundo exato.</p>}
                  </div>
                  {videoUrl && (
                    <video
                      ref={video}
                      src={videoUrl}
                      controls
                      playsInline
                      onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
                      className="max-h-[360px] w-full rounded-[12px] bg-black max-md:max-h-[420px]"
                    />
                  )}
                </div>
              </Panel>

              {d.causes.length > 0 && (
                <section aria-labelledby="df-causes">
                  <h2 id="df-causes" className="condensed mb-1 text-[16px] font-semibold">
                    Causas prováveis
                  </h2>
                  <p className="mb-3 text-xs text-ink-faint">Em ordem pela força da evidência. Nenhuma é certeza: confira cada uma no vídeo.</p>
                  <ol className="space-y-3">
                    {d.causes.map((c, i) => (
                      <CauseCard key={c.id} c={c} rank={i + 1} m={m} onSeek={seek} />
                    ))}
                  </ol>
                </section>
              )}

              {d.comparison.length > 0 && (
                <Panel title="Você contra o seu acerto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-ink-faint">
                        <th className="pb-2 font-normal" />
                        <th className="pb-2 font-normal">Este vídeo</th>
                        <th className="pb-2 font-normal">O que deu certo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.comparison.map((r) => (
                        <tr key={r.label} className="border-t border-line">
                          <td className="py-2 pr-3 text-ink-muted">{r.label}</td>
                          <td className="py-2 pr-3 font-medium tabular">{r.mine}</td>
                          <td className="py-2 tabular">{r.hit}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Panel>
              )}

              {!needsData && (
                <Panel title="Mandar outro print">
                  <PrintDrop a={a} save={save} onHelp={() => setHelp(true)} pick={needsData ? 0 : pick} />
                </Panel>
              )}
              <DataFold a={a} save={save} onHelp={() => setHelp(true)} />
              <HitPanel a={a} save={save} />
              <AiPanel a={a} d={d} save={save} />

              <Fold title="O que não foi avaliado" hint={`${d.notEvaluated.length} ${d.notEvaluated.length === 1 ? "item" : "itens"}`}>
                <ul className="space-y-1.5 text-sm text-ink-muted">
                  {d.notEvaluated.map((n) => (
                    <li key={n} className="flex gap-2">
                      <span className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-ink-faint" aria-hidden />
                      {n}
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-ink-faint">
                  O Desflopa não promete visualizações nem garante viral. Medido no aparelho: {!m ? "—" : m.frames.length ? `${m.frames.length} quadros de ${clock(m.duration)}${m.audio ? " e o som" : ""}` : `o som de ${clock(m.duration)}`}.
                </p>
              </Fold>
            </>
          )}
        </div>
      </div>
      <input
        ref={reopen}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) rememberVideo(id, f);
        }}
      />
      <HowTo
        open={help}
        onClose={() => setHelp(false)}
        platform={a.platform}
        done={{ curve: a.retention.length >= 2, views: !!a.metrics.views, avg: !!a.metrics.avgWatchSeconds }}
        onReadPrint={() => setPick((n) => n + 1)}
      />
    </div>
  );
}

function DataFold({ a, save, onHelp }: { a: Autopsy; save: (p: AutopsyPatch) => Promise<void>; onHelp: () => void }) {
  const [reading, setReading] = useState(false);
  return (
    <Fold title="Dados do vídeo" hint="corrigir, digitar à mão e mais detalhes">
      <div>
        <p className="mb-1.5 text-xs text-ink-muted">Onde o vídeo foi postado</p>
        <div role="radiogroup" aria-label="Plataforma" className="flex flex-wrap gap-1.5">
          {PLATFORMS.map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={a.platform === p}
              onClick={() => void save({ platform: a.platform === p ? null : p })}
              className={cn(
                "inline-flex h-[30px] items-center gap-1.5 rounded-ctl border px-3 text-sm",
                a.platform === p ? "border-tally/70 bg-tally-soft text-ink" : "border-line-strong text-ink-muted hover:text-ink",
              )}
            >
              <PlatformMark platform={p} muted={a.platform !== p} /> {PLATFORM_LABEL[p]}
            </button>
          ))}
        </div>
      </div>
      <MetricsFields m={a.metrics} onSave={(metrics) => void save({ metrics })} prefix="v1" part="essential" platform={a.platform} />
      <RetentionField
        idPrefix="v1"
        points={a.retention}
        duration={a.measurements?.duration ?? 60}
        onSave={(retention) => void save({ retention })}
        reading={reading}
        onReading={setReading}
        onHelp={onHelp}
      />
      <MetricsFields m={a.metrics} onSave={(metrics) => void save({ metrics })} prefix="v1" part="more" />
      <div className="grid grid-cols-2 gap-3 max-md:grid-cols-1">
        <TextField id="df-intention" label="A intenção do vídeo, em uma frase" value={a.intention} placeholder="Ex.: ensinar a fazer pão sem sova" onSave={(intention) => void save({ intention })} />
        <TextField id="df-posted" label="Data e horário da postagem" value={a.postedAt} placeholder="Ex.: terça, 12/12, às 19h" onSave={(postedAt) => void save({ postedAt })} />
      </div>
      <TextField id="df-caption" label="Legenda usada" value={a.caption} onSave={(caption) => void save({ caption })} />
      <TextField id="df-script" label="Fala ou roteiro do vídeo (cole o texto)" value={a.script} rows={6} onSave={(script) => void save({ script })} />
      <p className="text-[11.5px] text-ink-faint">Sem o texto? Em "Ler o roteiro com IA", a sua IA transcreve a fala do vídeo para você.</p>
    </Fold>
  );
}
