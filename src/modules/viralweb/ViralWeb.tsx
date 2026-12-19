import { ArrowLeft, ExternalLink } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { navigate } from "@/app/router";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/time";
import { PageHeader } from "@/layouts/PageHeader";
import { openExternal } from "@/services/native";
import { DIMENSIONS, FORMATS, INTENT, dimensionById, type DimensionId } from "./content";
import { FormatArt } from "./FormatArt";
import { recentReferences, RECENT_MONTHS } from "./references";

const SIZE = 520;
const C = SIZE / 2;
const R = 196;
const angle = (i: number) => ((-90 + i * 45) * Math.PI) / 180;
const at = (i: number, r: number) => [C + r * Math.cos(angle(i)), C + r * Math.sin(angle(i))] as const;
const ring = (r: number) => DIMENSIONS.map((_, i) => at(i, r).join(",")).join(" ");

function Spider({ facing }: { facing: number }) {
  // Legs: hip, knee, foot on the right side; mirrored on the left.
  const legs = [
    [4, -10, 22, -30, 30, -44],
    [6, -4, 28, -10, 40, -22],
    [6, 4, 28, 12, 40, 24],
    [4, 10, 22, 30, 30, 46],
  ];
  return (
    <g
      transform={`translate(${C} ${C}) rotate(${facing})`}
      style={{ transition: "transform 420ms var(--ease-out, ease-out)" }}
      aria-hidden
    >
      {legs.map(([hx, hy, kx, ky, fx, fy], i) => (
        <g key={i} fill="none" stroke="var(--color-ink-faint)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d={`M${hx} ${hy}L${kx} ${ky}L${fx} ${fy}`} />
          <path d={`M${-hx!} ${hy}L${-kx!} ${ky}L${-fx!} ${fy}`} />
        </g>
      ))}
      <ellipse cx="0" cy="22" rx="15" ry="19" fill="var(--color-ink-muted)" />
      <circle cx="0" cy="-4" r="11" fill="var(--color-ink-muted)" />
      <circle cx="-4" cy="-10" r="2.4" fill="var(--color-tally)" />
      <circle cx="4" cy="-10" r="2.4" fill="var(--color-tally)" />
    </g>
  );
}

function Web({ selected, onSelect }: { selected: number; onSelect: (i: number) => void }) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  function onKey(e: KeyboardEvent, i: number) {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + DIMENSIONS.length) % DIMENSIONS.length;
    onSelect(next);
    buttons.current[next]?.focus();
  }
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[480px]">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="absolute inset-0 h-full w-full" aria-hidden>
        {[60, 110, 160].map((r) => (
          <polygon key={r} points={ring(r)} fill="none" stroke="var(--color-line-strong)" strokeWidth="1.2" />
        ))}
        {DIMENSIONS.map((_, i) => {
          const [x, y] = at(i, R - 26);
          const on = i === selected;
          return (
            <line
              key={i}
              x1={C}
              y1={C}
              x2={x}
              y2={y}
              stroke={on ? "var(--color-tally)" : "var(--color-line-strong)"}
              strokeWidth={on ? 2.2 : 1.2}
            />
          );
        })}
        <Spider facing={selected * 45} />
      </svg>
      <div role="radiogroup" aria-label="Dimensões" className="absolute inset-0">
        {DIMENSIONS.map((d, i) => {
          const [x, y] = at(i, R);
          const on = i === selected;
          return (
            <button
              key={d.id}
              ref={(el) => {
                buttons.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              onClick={() => onSelect(i)}
              onKeyDown={(e) => onKey(e, i)}
              style={{ left: `${(x / SIZE) * 100}%`, top: `${(y / SIZE) * 100}%` }}
              className={cn(
                "absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px] whitespace-nowrap transition-colors",
                on
                  ? "border-tally bg-tally text-tally-ink font-semibold"
                  : "border-line-strong bg-canvas text-ink-muted hover:border-line-hover hover:text-ink",
              )}
            >
              <span className="tabular text-[11px] opacity-70">{i + 1}</span>
              {d.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h4 className="text-sm font-semibold">{title}</h4>
      <ul className="mt-1.5 space-y-1.5">
        {items.map((t) => (
          <li key={t} className="flex gap-2 text-sm leading-relaxed text-ink-muted">
            <span className="mt-[9px] size-1 shrink-0 rounded-full bg-ink-faint" aria-hidden />
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

function DimensionDetail({ id, onFormat }: { id: DimensionId; onFormat: (id: string) => void }) {
  const d = dimensionById(id);
  const formats = FORMATS.filter((f) => f.dims.includes(id));
  return (
    <div aria-live="polite" className="min-w-0">
      <div className="text-xs text-ink-faint">Dimensão {DIMENSIONS.indexOf(d) + 1} de 8</div>
      <h3 className="condensed mt-1 text-[22px] leading-tight font-semibold">{d.name}</h3>
      <p className="mt-1 text-[15px] text-tally">{d.question}</p>
      <p className="mt-3 max-w-[62ch] text-sm leading-relaxed text-ink-muted">{d.explain}</p>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <List title="Exemplos práticos" items={d.examples} />
        <List title="Como aplicar" items={d.apply} />
      </div>
      <p className="mt-5 max-w-[62ch] border-l-2 border-line-strong pl-3 text-sm leading-relaxed text-ink-muted">
        <span className="text-ink">Cuidado: </span>
        {d.care}
      </p>
      <div className="mt-5">
        <h4 className="text-sm font-semibold">Formatos que costumam trabalhar {d.name.toLowerCase()}</h4>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {formats.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => onFormat(f.id)}
              className="rounded-full border border-line-strong px-2.5 py-0.5 text-xs text-ink-muted hover:border-line-hover hover:text-ink"
            >
              {f.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Intent() {
  return (
    <section aria-labelledby="vw-intent" className="rounded-panel border border-tally/40 bg-tally-soft px-6 py-5">
      <h2 id="vw-intent" className="condensed text-[20px] font-semibold">
        Intenção criativa
      </h2>
      <p className="mt-1 max-w-[70ch] text-sm leading-relaxed text-ink-muted">
        Todo vídeo precisa de um motivo claro para existir. Antes de gravar, responda a estas quatro perguntas. Elas não são um
        formulário: são o jeito de pensar antes de produzir, em vez de gravar qualquer coisa e torcer.
      </p>
      <ol className="mt-5 grid gap-x-8 gap-y-5 md:grid-cols-2">
        {INTENT.map((q, i) => (
          <li key={q.question} className="flex gap-3">
            <span className="tabular mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-tally text-[12px] font-semibold text-tally-ink">
              {i + 1}
            </span>
            <div>
              <h3 className="text-sm font-semibold">{q.question}</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">{q.why}</p>
              <p className="mt-1.5 text-xs text-ink-faint">Exemplo: “{q.example}”</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function FormatDetail({ id, onDimension }: { id: string; onDimension: (id: DimensionId) => void }) {
  const f = FORMATS.find((x) => x.id === id)!;
  const refs = recentReferences(f.id, Date.now());
  return (
    <div className="flex min-w-0 gap-6" aria-live="polite">
      <FormatArt id={f.id} size={132} label={`Esquema do formato ${f.name}`} />
      <div className="min-w-0">
        <h3 className="condensed text-[20px] leading-tight font-semibold">{f.name}</h3>
        <p className="mt-2 max-w-[62ch] text-sm leading-relaxed text-ink-muted">{f.how}</p>
        <div className="mt-4">
          <List title="Quando usar" items={f.when} />
        </div>
        <p className="mt-4 max-w-[62ch] border-l-2 border-line-strong pl-3 text-sm leading-relaxed text-ink-muted">
          <span className="text-ink">Cuidado: </span>
          {f.care}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-1.5 text-xs text-ink-faint">
          Trabalha mais:
          {f.dims.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onDimension(d)}
              className="rounded-full border border-line-strong px-2 py-0.5 text-ink-muted hover:border-line-hover hover:text-ink"
            >
              {dimensionById(d).name}
            </button>
          ))}
        </div>
        <div className="mt-5">
          <h4 className="text-sm font-semibold">Vídeos reais com este formato</h4>
          {refs.length ? (
            <ul className="mt-2 space-y-2.5">
              {refs.map((r) => (
                <li key={r.url}>
                  <button
                    type="button"
                    onClick={() => openExternal(r.url)}
                    className="group flex items-start gap-2 text-left text-sm hover:text-ink"
                  >
                    <ExternalLink size={13} className="mt-1 shrink-0 text-ink-faint group-hover:text-tally" />
                    <span className="min-w-0">
                      <span className="block text-ink group-hover:underline">{r.title}</span>
                      <span className="block text-xs text-ink-faint tabular">
                        {r.creator} · {r.platform} · publicado em {fmt.date(Date.parse(`${r.publishedAt}T12:00:00Z`))}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 max-w-[62ch] text-sm text-ink-faint">
              Ainda não há exemplos conferidos dos últimos {RECENT_MONTHS} meses para este formato. Só aparecem aqui vídeos reais, com
              plataforma e data de publicação conferidas, e eles saem da lista quando ficam antigos.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export function ViralWeb() {
  const [dim, setDim] = useState(0);
  const [format, setFormat] = useState(FORMATS[0]!.id);
  const webRef = useRef<HTMLElement>(null);
  const libRef = useRef<HTMLElement>(null);

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="The Viral Web" meta="Creator Preflight · aprender como as pessoas consomem conteúdo">
        <Button variant="ghost" icon={<ArrowLeft size={14} />} onClick={() => navigate({ module: "preflight" })}>
          Revisões
        </Button>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1080px] space-y-12 px-8 py-7">
          <div className="max-w-[72ch]">
            <p className="text-[15px] leading-relaxed">
              Por que algumas pessoas param para assistir, ficam até o fim e mandam para os amigos? A teia mostra oito motivos. Explore
              cada um com exemplos e jeitos de aplicar no seu conteúdo.
            </p>
            <p className="mt-2 text-sm text-ink-muted">
              Isto é material para aprender. Não avalia vídeos, não dá nota e não promete alcance: nenhum formato ou técnica garante que
              um vídeo vá viralizar. A decisão criativa é sempre sua.
            </p>
          </div>

          <section ref={webRef} aria-labelledby="vw-web" className="scroll-mt-4">
            <h2 id="vw-web" className="sr-only">
              As oito dimensões
            </h2>
            <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,480px)_minmax(0,1fr)]">
              <Web selected={dim} onSelect={setDim} />
              <DimensionDetail
                id={DIMENSIONS[dim]!.id}
                onFormat={(id) => {
                  setFormat(id);
                  libRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
              />
            </div>
          </section>

          <Intent />

          <section ref={libRef} aria-labelledby="vw-lib" className="scroll-mt-4">
            <h2 id="vw-lib" className="condensed text-[20px] font-semibold">
              Biblioteca de formatos
            </h2>
            <p className="mt-1 max-w-[70ch] text-sm text-ink-muted">
              Jeitos de organizar um vídeo que você vê todos os dias. Entenda a lógica de cada um e use quando fizer sentido para a sua
              ideia, não porque está na moda.
            </p>
            <div className="mt-5 grid items-start gap-8 md:grid-cols-[240px_minmax(0,1fr)]">
              <ul role="listbox" aria-label="Formatos" className="space-y-px">
                {FORMATS.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={f.id === format}
                      onClick={() => setFormat(f.id)}
                      className={cn(
                        "flex h-9 w-full items-center gap-2.5 rounded-ctl px-2 text-left text-[13px] transition-colors",
                        f.id === format ? "bg-active text-ink" : "text-ink-muted hover:bg-hover hover:text-ink",
                      )}
                    >
                      <FormatArt id={f.id} size={14} />
                      <span className="truncate">{f.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <FormatDetail
                id={format}
                onDimension={(d) => {
                  setDim(DIMENSIONS.findIndex((x) => x.id === d));
                  webRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
