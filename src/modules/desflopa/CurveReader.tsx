import { useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input, Label } from "@/components/ui/Field";
import { errorMessage, toast } from "@/components/ui/Toast";
import { colorAt, dominantColor, normalize, traceCurve, type ChartBox, type Raster, type RetentionPoint } from "@/services/desflopa/curve";
import { readImage } from "@/services/desflopa/extract";

type Step = "start" | "end" | "line" | "done";

const STEP_TEXT: Record<Step, string> = {
  start: "Toque no começo do gráfico: o canto de cima, à esquerda (0:00 e 100%).",
  end: "Agora no fim do gráfico: o canto de baixo, à direita (fim do vídeo e 0%).",
  line: "Por último, toque em cima da linha da curva.",
  done: "Confira a linha amarela. Se não bater com a curva, refaça os toques.",
};

/**
 * Reads the retention curve from a screenshot, on the device: three taps
 * (two corners and the line), then the line is followed column by column.
 * The screenshot is only read here and never saved.
 */
export function CurveReader({ open, onClose, duration, onDone }: { open: boolean; onClose: () => void; duration: number; onDone: (points: RetentionPoint[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [img, setImg] = useState<{ raster: Raster; url: string } | null>(null);
  const [taps, setTaps] = useState<{ x: number; y: number }[]>([]);
  const [top, setTop] = useState("100");
  const [bottom, setBottom] = useState("0");
  const [seconds, setSeconds] = useState(String(Math.round(duration)));

  useEffect(() => () => (img ? URL.revokeObjectURL(img.url) : undefined), [img]);
  useEffect(() => {
    if (!open) {
      setImg(null);
      setTaps([]);
    } else setSeconds(String(Math.round(duration)));
  }, [open, duration]);

  const step: Step = taps.length === 0 ? "start" : taps.length === 1 ? "end" : taps.length === 2 ? "line" : "done";
  const box: ChartBox | null =
    taps.length >= 2 ? { left: Math.min(taps[0]!.x, taps[1]!.x), top: Math.min(taps[0]!.y, taps[1]!.y), right: Math.max(taps[0]!.x, taps[1]!.x), bottom: Math.max(taps[0]!.y, taps[1]!.y) } : null;

  const traced = useMemo(() => {
    if (!img || !box || taps.length < 3) return [];
    const tap = taps[2]!;
    let color = colorAt(img.raster, tap.x, tap.y);
    const sat = (Math.max(...color) - Math.min(...color)) / Math.max(1, Math.max(...color));
    if (sat < 0.25) color = dominantColor(img.raster, box) ?? color;
    const dur = Number(seconds.replace(",", ".")) || duration;
    // One point every half second (the grid the drops are found on), 8 to 40 points.
    const samples = Math.max(8, Math.min(40, Math.round(dur * 2) + 1));
    return traceCurve(img.raster, box, color, { duration: dur, topPct: Number(top.replace(",", ".")), bottomPct: Number(bottom.replace(",", ".")) }, samples);
  }, [img, box, taps, top, bottom, seconds, duration]);

  async function pick(file: File | undefined) {
    if (!file) return;
    try {
      setImg(await readImage(file));
      setTaps([]);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  function tap(e: React.MouseEvent<HTMLDivElement>) {
    if (!img || taps.length >= 3) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * img.raster.width;
    const y = ((e.clientY - r.top) / r.height) * img.raster.height;
    setTaps([...taps, { x, y }]);
  }

  const toView = (p: RetentionPoint) => {
    if (!box || !img) return "";
    const dur = Number(seconds) || duration;
    const px = box.left + (p.t / dur) * (box.right - box.left);
    const frac = (p.pct - Number(top)) / (Number(bottom) - Number(top) || -100);
    const py = box.top + frac * (box.bottom - box.top);
    return `${(px / img.raster.width) * 100},${(py / img.raster.height) * 100}`;
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Ler a curva do print"
      description="O print é lido só aqui no aparelho e não é guardado."
      width={620}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            disabled={traced.length < 3}
            onClick={() => {
              onDone(normalize(traced, Number(seconds) || duration));
              onClose();
            }}
          >
            Usar estes {traced.length} pontos
          </Button>
        </>
      }
    >
      {!img ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-ink-muted">
            Escolha o print da curva de retenção (o gráfico de "público que continua assistindo"). Se o print não estiver legível, feche e digite os pontos à mão.
          </p>
          <Button icon={<ImagePlus size={14} />} onClick={() => input.current?.click()} data-autofocus>
            Escolher o print
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm" aria-live="polite">
            {STEP_TEXT[step]}
          </p>
          <div className="relative cursor-crosshair overflow-hidden rounded-ctl border border-line" onClick={tap}>
            <img src={img.url} alt="Print da curva de retenção" className="block w-full" draggable={false} />
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
              {box && (
                <rect
                  x={(box.left / img.raster.width) * 100}
                  y={(box.top / img.raster.height) * 100}
                  width={((box.right - box.left) / img.raster.width) * 100}
                  height={((box.bottom - box.top) / img.raster.height) * 100}
                  fill="none"
                  stroke="var(--color-ink)"
                  strokeDasharray="1 1"
                  strokeWidth="0.3"
                />
              )}
              {traced.length > 1 && <polyline points={traced.map(toView).join(" ")} fill="none" stroke="var(--color-tally)" strokeWidth="3" strokeDasharray="6 4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
            </svg>
            {taps.map((t, i) => (
              <span
                key={i}
                className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-canvas bg-tally"
                style={{ left: `${(t.x / img.raster.width) * 100}%`, top: `${(t.y / img.raster.height) * 100}%` }}
              />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-3 max-sm:grid-cols-1">
            <div>
              <Label htmlFor="cr-top">Valor no topo (%)</Label>
              <Input id="cr-top" inputMode="decimal" value={top} onChange={(e) => setTop(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="cr-bottom">Valor embaixo (%)</Label>
              <Input id="cr-bottom" inputMode="decimal" value={bottom} onChange={(e) => setBottom(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="cr-dur">Fim do gráfico (s)</Label>
              <Input id="cr-dur" inputMode="decimal" value={seconds} onChange={(e) => setSeconds(e.target.value)} />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={<RotateCcw size={13} />} onClick={() => setTaps([])}>
              Refazer os toques
            </Button>
            <Button size="sm" variant="ghost" onClick={() => input.current?.click()}>
              Outro print
            </Button>
          </div>
          {step === "done" && traced.length < 3 && <p className="text-xs text-danger">Não achei a linha. Toque bem em cima dela, ou digite os pontos à mão.</p>}
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </Dialog>
  );
}
