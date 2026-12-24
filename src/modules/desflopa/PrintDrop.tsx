import { useEffect, useRef, useState } from "react";
import { Check, ImagePlus, Loader2, MousePointerClick, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import type { PlatformMetrics } from "@/services/desflopa/diagnose";
import { clock } from "@/services/desflopa/measure";
import { readPrints, type PrintReading } from "@/services/desflopa/print";
import type { Autopsy, AutopsyPatch } from "@/services/repos/autopsies";
import { CurveReader } from "./CurveReader";

const secs = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`;
const num = (n: number) => n.toLocaleString("pt-BR");

/** The numbers that were read, as short labelled values. */
function readValues(m: PlatformMetrics): [string, string][] {
  const out: [string, string][] = [];
  if (m.views != null) out.push(["Visualizações", num(m.views)]);
  if (m.avgWatchSeconds != null) out.push(["Tempo médio", secs(m.avgWatchSeconds)]);
  if (m.completionPct != null) out.push(["Viram até o fim", `${num(m.completionPct)}%`]);
  if (m.likes != null) out.push(["Curtidas", num(m.likes)]);
  if (m.comments != null) out.push(["Comentários", num(m.comments)]);
  if (m.shares != null) out.push(["Compartilhamentos", num(m.shares)]);
  if (m.saves != null) out.push(["Salvos", num(m.saves)]);
  if (m.sources?.fyp != null) out.push(["Para Você", `${num(m.sources.fyp)}%`]);
  if (m.sources?.following != null) out.push(["Seguidores", `${num(m.sources.following)}%`]);
  if (m.sources?.profile != null) out.push(["Perfil", `${num(m.sources.profile)}%`]);
  if (m.sources?.search != null) out.push(["Busca", `${num(m.sources.search)}%`]);
  return out;
}

/**
 * "Send the screenshots": the curve and the numbers are read by themselves
 * (src/services/desflopa/print.ts) and saved; the person only checks.
 * Takes several screenshots at once, by button, drag and drop or paste.
 */
export function PrintDrop({ a, save, onHelp, big, pick }: { a: Autopsy; save: (p: AutopsyPatch) => Promise<void>; onHelp: () => void; big?: boolean; pick?: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<string | null>(null);
  const [result, setResult] = useState<PrintReading | null>(null);
  const [over, setOver] = useState(false);
  const [taps, setTaps] = useState<{ file: File | null } | null>(null);
  const duration = a.measurements?.duration ?? null;
  // "Mandar o print" in the tutorial opens the picker here.
  useEffect(() => {
    if (pick) input.current?.click();
  }, [pick]);

  async function read(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length || step) return;
    try {
      const r = await readPrints(images, duration, setStep);
      const patch: AutopsyPatch = {};
      if (r.points.length) patch.retention = r.points;
      if (Object.keys(r.metrics).length) {
        patch.metrics = { ...a.metrics, ...r.metrics, sources: r.metrics.sources || a.metrics.sources ? { ...a.metrics.sources, ...r.metrics.sources } : undefined };
      }
      if (patch.retention || patch.metrics) await save(patch);
      setResult(r);
      if (!patch.retention && !patch.metrics) toast.error("Não consegui ler nada nesse print. Confira se é a tela de resultados do vídeo, ou digite os números abaixo.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setStep(null);
    }
  }

  // Paste a screenshot anywhere on the screen (Ctrl+V on the computer).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable]")) return;
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
      if (files.length) {
        e.preventDefault();
        void read(files);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  const values = result ? readValues(result.metrics) : [];
  const gotSomething = !!result && (result.points.length > 0 || values.length > 0);

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void read([...e.dataTransfer.files]);
        }}
        className={cn(
          "flex items-center gap-4 rounded-[18px] border-2 border-dashed p-4 transition-colors max-sm:flex-col max-sm:items-start",
          over ? "border-tally bg-tally-tint" : "border-line-strong",
          big && !result && "p-5",
        )}
      >
        <span className={cn("flex shrink-0 items-center justify-center rounded-full bg-tally text-tally-ink", big && !result ? "h-12 w-12" : "h-10 w-10")}>
          {step ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <ScanLine size={20} aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn("font-semibold", big && !result ? "text-[15px]" : "text-sm")}>{step ?? "Envie o print dos resultados do vídeo"}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
            {step ? "Só aqui no aparelho. Leva alguns segundos." : "O gráfico de retenção e os números são lidos sozinhos. Pode mandar mais de um print de uma vez."}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button variant="primary" icon={<ImagePlus size={14} />} disabled={!!step} onClick={() => input.current?.click()}>
            {a.retention.length >= 2 || a.metrics.views ? "Enviar outro print" : "Escolher os prints"}
          </Button>
          <button type="button" onClick={onHelp} className="text-xs text-ink-muted underline underline-offset-2 hover:text-ink">
            Onde acho?
          </button>
        </div>
      </div>

      {result && (
        <div className="mt-3 rounded-[16px] bg-lane p-4" aria-live="polite">
          {gotSomething ? (
            <>
              <p className="flex items-center gap-2 text-sm font-semibold">
                <Check size={15} className="text-ok" aria-hidden /> Lido do print. Confira:
              </p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {result.points.length > 0 && (
                  <li className="rounded-full border border-line-strong bg-raised px-2.5 py-1 text-xs">
                    Curva: {result.points.length} pontos, de 100% a {num(result.points[result.points.length - 1]!.pct)}% em {clock(result.points[result.points.length - 1]!.t)}
                  </li>
                )}
                {values.map(([k, v]) => (
                  <li key={k} className="rounded-full border border-line-strong bg-raised px-2.5 py-1 text-xs">
                    {k}: <span className="font-semibold tabular">{v}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {result.points.length > 0 ? (
                  <Button size="sm" variant="ghost" icon={<MousePointerClick size={13} />} onClick={() => setTaps({ file: result.curveFile })}>
                    A curva saiu errada? Ajustar com toques
                  </Button>
                ) : (
                  <>
                    <span className="text-xs text-ink-muted">Não achei o gráfico de retenção {result.unread.length ? "nesses prints" : "neste print"}.</span>
                    <Button size="sm" variant="ghost" icon={<MousePointerClick size={13} />} onClick={() => setTaps({ file: null })}>
                      Marcar com 3 toques
                    </Button>
                  </>
                )}
                <span className="text-xs text-ink-faint">Algum número errado? Corrija em "Dados do vídeo".</span>
              </div>
            </>
          ) : (
            <p className="text-sm text-ink-muted">Não li nada nesse print. Mande a tela de resultados do vídeo (com o gráfico e os números), ou digite os números em "Dados do vídeo".</p>
          )}
        </div>
      )}

      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          void read(files);
        }}
      />
      <CurveReader open={!!taps} file={taps?.file} onClose={() => setTaps(null)} duration={duration ?? 60} onDone={(retention) => void save({ retention })} />
    </div>
  );
}
