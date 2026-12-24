import { useLayoutEffect, useRef, useState } from "react";
import { retentionAt, type Drop, type RetentionPoint } from "@/services/desflopa/curve";
import { clock, type Stretch } from "@/services/desflopa/measure";

/**
 * The video on one line: the retention curve (when there is one), the drops,
 * the cuts and the silences. Hover reads the curve; a click seeks the video.
 */
export function Timeline({
  duration,
  points,
  drops,
  cuts,
  silences,
  still,
  current,
  onSeek,
}: {
  duration: number;
  points: RetentionPoint[];
  drops: Drop[];
  cuts: number[];
  silences: Stretch[];
  still: Stretch[];
  current?: number | null;
  onSeek?: (t: number) => void;
}) {
  // Drawn at the real width, so text stays readable on a phone.
  const box = useRef<HTMLElement>(null);
  const [W, setW] = useState(640);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const plotTop = 12;
  const hasCurve = points.length >= 2;
  const plotH = hasCurve ? (W < 480 ? 130 : 150) : 0;
  const stripY = plotTop + plotH + (hasCurve ? 14 : 0);
  const H = stripY + 40;
  const padL = 34;
  const padR = 10;
  const max = Math.max(100, ...points.map((p) => p.pct));
  const x = (t: number) => padL + (Math.max(0, Math.min(duration, t)) / duration) * (W - padL - padR);
  const y = (pct: number) => plotTop + (1 - pct / max) * plotH;
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const tAt = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    const sx = ((clientX - r.left) / r.width) * W;
    return Math.max(0, Math.min(duration, ((sx - padL) / (W - padL - padR)) * duration));
  };
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.pct).toFixed(1)}`).join("");
  const hoverPct = hover !== null && hasCurve ? retentionAt(points, hover) : null;

  return (
    <figure ref={box} className="m-0">
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="block w-full touch-none select-none"
        role="img"
        aria-label={hasCurve ? "Curva de retenção com quedas, cortes e silêncios" : "Linha do tempo do vídeo com cortes e silêncios"}
        onPointerMove={(e) => setHover(tAt(e.clientX))}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => onSeek?.(tAt(e.clientX))}
        style={{ cursor: onSeek ? "pointer" : "default" }}
      >
        {hasCurve && (
          <g>
            {[0, 50, 100].map((g) => (
              <g key={g}>
                <line x1={padL} x2={W - padR} y1={y(g)} y2={y(g)} stroke="var(--color-line)" strokeWidth="1" />
                <text x={padL - 6} y={y(g) + 3.5} textAnchor="end" fontSize="10" fill="var(--color-ink-faint)">
                  {g}%
                </text>
              </g>
            ))}
            {drops.map((d) => (
              <rect key={d.from} x={x(d.from)} width={Math.max(2, x(d.to) - x(d.from))} y={plotTop} height={plotH} fill="var(--color-danger)" opacity="0.14" rx="3" />
            ))}
            <path d={path} fill="none" stroke="var(--color-tally)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          </g>
        )}
        {/* Strip: still stretches, silences and cuts. */}
        <rect x={padL} width={W - padL - padR} y={stripY} height="12" rx="3" fill="var(--color-lane)" />
        {still.map((s) => (
          <rect key={`st${s.from}`} x={x(s.from)} width={Math.max(2, x(s.to) - x(s.from))} y={stripY} height="12" rx="3" fill="var(--color-ink-faint)" opacity="0.45" />
        ))}
        {silences.map((s) => (
          <rect key={`si${s.from}`} x={x(s.from)} width={Math.max(2, x(s.to) - x(s.from))} y={stripY + 3} height="6" rx="3" fill="var(--color-ink-muted)" />
        ))}
        {cuts.map((c) => (
          <line key={`c${c}`} x1={x(c)} x2={x(c)} y1={stripY - 3} y2={stripY + 15} stroke="var(--color-ink)" strokeWidth="1.5" strokeLinecap="round" />
        ))}
        <text x={padL} y={H - 4} fontSize="10" fill="var(--color-ink-faint)">
          0:00
        </text>
        <text x={W - padR} y={H - 4} textAnchor="end" fontSize="10" fill="var(--color-ink-faint)">
          {clock(duration)}
        </text>
        {current != null && <line x1={x(current)} x2={x(current)} y1={plotTop} y2={stripY + 14} stroke="var(--color-ink)" strokeWidth="1" opacity="0.6" />}
        {hover !== null && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={plotTop} y2={stripY + 14} stroke="var(--color-ink-muted)" strokeWidth="1" strokeDasharray="3 3" />
            {hoverPct !== null && <circle cx={x(hover)} cy={y(hoverPct)} r="4" fill="var(--color-tally)" stroke="var(--color-canvas)" strokeWidth="2" />}
            <text x={Math.min(W - 90, Math.max(padL + 4, x(hover) + 6))} y={plotTop + 10} fontSize="11" fill="var(--color-ink)">
              {clock(hover)}
              {hoverPct !== null ? ` · ${Math.round(hoverPct)}% assistindo` : ""}
            </text>
          </g>
        )}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-ink-muted">
        {hasCurve && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-[2px] w-4 rounded bg-tally" aria-hidden /> Retenção
          </span>
        )}
        {hasCurve && drops.length > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-[3px] bg-danger/25" aria-hidden /> Queda forte
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-[2px] rounded bg-ink" aria-hidden /> Corte
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-4 rounded bg-ink-muted" aria-hidden /> Silêncio
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-4 rounded-[3px] bg-ink-faint/45" aria-hidden /> Trecho parado
        </span>
      </figcaption>
    </figure>
  );
}
