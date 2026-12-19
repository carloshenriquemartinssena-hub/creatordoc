import type { ReactNode } from "react";

/**
 * Schematic drawings of each format, in a vertical 9:16 frame. They show how
 * the screen is organised, not anybody's real video.
 */
const T = "var(--color-tally)";
const INK = "var(--color-ink-muted)";
const FAINT = "var(--color-ink-faint)";
const LINE = "var(--color-line-strong)";
const SOFT = "var(--color-tally-soft)";
const BG = "var(--color-raised)";

/** A head and shoulders. */
function Person({ x, y, s = 1, fill = FAINT }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={fill}>
      <circle cx="0" cy="-14" r="9" />
      <path d="M-18 14c0-12 8-18 18-18s18 6 18 18z" />
    </g>
  );
}

function Bar({ x, y, w, h = 4, fill = FAINT }: { x: number; y: number; w: number; h?: number; fill?: string }) {
  return <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={fill} />;
}

const ART: Record<string, ReactNode> = {
  "tela-dividida": (
    <>
      <rect x="6" y="6" width="78" height="72" rx="3" fill={SOFT} stroke={T} strokeOpacity=".5" />
      <path d="M38 32l14 10-14 10z" fill={T} />
      <line x1="6" y1="82" x2="84" y2="82" stroke={LINE} />
      <Person x={45} y={130} s={1.3} />
    </>
  ),
  "legendas-dinamicas": (
    <>
      <Person x={45} y={70} s={1.5} />
      <Bar x={14} y={110} w={18} h={8} />
      <rect x="35" y="108" width="24" height="12" rx="3" fill={T} className="vw-blink" />
      <Bar x={62} y={110} w={14} h={8} />
      <Bar x={22} y={126} w={46} h={6} fill={LINE} />
    </>
  ),
  pov: (
    <>
      <Bar x={10} y={12} w={36} h={7} fill={T} />
      <rect x="10" y="40" width="70" height="44" rx="3" fill="none" stroke={LINE} />
      <Person x={45} y={70} s={0.9} fill={INK} />
      <path d="M8 160c4-22 10-34 22-38l8 4-6 34zM82 160c-4-22-10-34-22-38l-8 4 6 34z" fill={FAINT} />
    </>
  ),
  "cortes-rapidos": (
    <>
      {[0, 1, 2, 3].map((i) => (
        <rect
          key={i}
          x={12 + i * 6}
          y={26 + i * 24}
          width="54"
          height="30"
          rx="3"
          fill={i === 3 ? SOFT : BG}
          stroke={i === 3 ? T : LINE}
        />
      ))}
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <line key={i} x1={14 + i * 10} y1="146" x2={14 + i * 10} y2={152} stroke={i % 2 ? FAINT : T} strokeWidth="2" />
      ))}
    </>
  ),
  storytelling: (
    <>
      <path d="M12 120c14 0 18-10 26-30s14-50 24-50 12 30 18 60" fill="none" stroke={INK} strokeWidth="2" />
      {[
        [12, 120],
        [38, 90],
        [62, 40],
        [80, 100],
      ].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="5" fill={i === 2 ? T : BG} stroke={i === 2 ? T : INK} strokeWidth="2" />
      ))}
      <Bar x={10} y={140} w={20} />
      <Bar x={34} y={140} w={20} />
      <Bar x={58} y={140} w={22} fill={T} />
    </>
  ),
  "green-screen": (
    <>
      <rect x="6" y="6" width="78" height="96" rx="3" fill={BG} stroke={LINE} />
      <Bar x={14} y={16} w={54} h={6} fill={INK} />
      <Bar x={14} y={28} w={40} />
      <path d="M16 86l14-16 12 8 16-22 14 12" fill="none" stroke={T} strokeWidth="2.5" />
      <Person x={45} y={146} s={1.4} fill={INK} />
    </>
  ),
  reacoes: (
    <>
      <rect x="44" y="10" width="40" height="52" rx="3" fill={SOFT} stroke={T} strokeOpacity=".6" />
      <path d="M60 28l10 8-10 8z" fill={T} />
      <g fill={FAINT}>
        <circle cx="40" cy="102" r="22" />
        <path d="M6 160c0-20 14-30 34-30s34 10 34 30z" />
      </g>
      <circle cx="33" cy="98" r="2.5" fill={BG} />
      <circle cx="47" cy="98" r="2.5" fill={BG} />
      <ellipse cx="40" cy="110" rx="5" ry="6" fill={BG} />
    </>
  ),
  "antes-depois": (
    <>
      <rect x="6" y="20" width="39" height="110" fill={BG} />
      {[0, 1, 2, 3, 4].map((i) => (
        <line key={i} x1={10 + i * 7} y1={30 + i * 18} x2={30 + i * 3} y2={46 + i * 16} stroke={FAINT} strokeWidth="2" />
      ))}
      <rect x="45" y="20" width="39" height="110" fill={SOFT} />
      <Bar x={52} y={40} w={24} fill={T} />
      <Bar x={52} y={56} w={24} fill={T} />
      <Bar x={52} y={72} w={24} fill={T} />
      <line x1="45" y1="14" x2="45" y2="136" stroke={INK} strokeWidth="2" />
      <circle cx="45" cy="75" r="7" fill={BG} stroke={INK} strokeWidth="2" />
      <Bar x={10} y={144} w={24} />
      <Bar x={56} y={144} w={24} fill={T} />
    </>
  ),
  desafios: (
    <>
      <text x="45" y="34" textAnchor="middle" fontSize="22" fontWeight="600" fill={T}>
        7 dias
      </text>
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <g key={i}>
          <rect x={10 + (i % 4) * 18} y={54 + Math.floor(i / 4) * 22} width="14" height="16" rx="2" fill={i < 5 ? SOFT : BG} stroke={i < 5 ? T : LINE} />
          {i < 5 && <path d={`M${13 + (i % 4) * 18} ${62 + Math.floor(i / 4) * 22}l3 3 5-6`} stroke={T} strokeWidth="1.8" fill="none" />}
        </g>
      ))}
      <text x="72" y="120" textAnchor="middle" fontSize="20" fontWeight="600" fill={INK}>
        ?
      </text>
      <Bar x={14} y={140} w={62} h={6} fill={LINE} />
      <Bar x={14} y={140} w={44} h={6} fill={T} />
    </>
  ),
  tutoriais: (
    <>
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <circle cx="18" cy={34 + i * 40} r="9" fill={i === 1 ? T : BG} stroke={i === 1 ? T : INK} strokeWidth="1.5" />
          <text x="18" y={38 + i * 40} textAnchor="middle" fontSize="11" fontWeight="600" fill={i === 1 ? "var(--color-tally-ink)" : INK}>
            {i + 1}
          </text>
          <Bar x={34} y={28 + i * 40} w={44} />
          <Bar x={34} y={38 + i * 40} w={30} fill={LINE} />
          {i < 2 && <line x1="18" y1={45 + i * 40} x2="18" y2={63 + i * 40} stroke={LINE} strokeWidth="2" />}
        </g>
      ))}
      <path d="M50 156l6-18 6 4 8-10 4 3-8 10 5 4z" fill={INK} />
    </>
  ),
  "voice-over": (
    <>
      <rect x="6" y="14" width="78" height="96" rx="3" fill={BG} stroke={LINE} />
      <circle cx="64" cy="36" r="9" fill={T} />
      <path d="M6 96l24-32 16 18 12-12 26 26v14H6z" fill={FAINT} />
      {[6, 14, 22, 10, 26, 16, 8, 20, 12, 24, 6, 14].map((h, i) => (
        <rect key={i} x={12 + i * 6} y={136 - h / 2} width="3" height={h} rx="1.5" fill={T} />
      ))}
    </>
  ),
  comparacoes: (
    <>
      <text x="25" y="28" textAnchor="middle" fontSize="16" fontWeight="600" fill={INK}>
        A
      </text>
      <text x="65" y="28" textAnchor="middle" fontSize="16" fontWeight="600" fill={T}>
        B
      </text>
      <line x1="45" y1="14" x2="45" y2="150" stroke={LINE} />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <Bar x={12} y={50 + i * 30} w={[26, 18, 22][i]!} h={8} fill={FAINT} />
          <Bar x={52} y={50 + i * 30} w={[20, 30, 26][i]!} h={8} fill={T} />
        </g>
      ))}
      <Bar x={20} y={142} w={50} h={4} fill={LINE} />
    </>
  ),
  "quebra-expectativa": (
    <>
      <path d="M12 130l20-30 20-30 10-16" fill="none" stroke={INK} strokeWidth="2.5" strokeDasharray="4 4" />
      <path d="M62 54c10 4 16 14 12 26s-14 20-28 22" fill="none" stroke={T} strokeWidth="3" />
      <path d="M50 96l-6 6 8 4" fill="none" stroke={T} strokeWidth="3" strokeLinejoin="round" />
      <text x="72" y="36" textAnchor="middle" fontSize="22" fontWeight="700" fill={T}>
        !
      </text>
      <Bar x={12} y={146} w={66} fill={LINE} />
    </>
  ),
  microdocumentario: (
    <>
      <rect x="6" y="14" width="78" height="62" rx="3" fill={BG} stroke={LINE} />
      <path d="M20 60l10-18 12 10 10-14 18 22z" fill={FAINT} />
      <path d="M62 28a7 7 0 1 1 0 .1M62 35l0 8" stroke={T} strokeWidth="2.5" fill="none" />
      <line x1="10" y1="96" x2="80" y2="96" stroke={LINE} strokeWidth="2" />
      {[14, 34, 54, 76].map((x, i) => (
        <circle key={x} cx={x} cy="96" r="4" fill={i === 2 ? T : BG} stroke={i === 2 ? T : INK} strokeWidth="1.5" />
      ))}
      <Bar x={10} y={114} w={66} />
      <Bar x={10} y={124} w={52} fill={LINE} />
      <Bar x={10} y={134} w={60} fill={LINE} />
    </>
  ),
  "satisfacao-visual": (
    <>
      {[46, 36, 26, 16, 6].map((r, i) => (
        <circle key={r} cx="45" cy="70" r={r} fill="none" stroke={i % 2 ? T : INK} strokeOpacity={i % 2 ? 1 : 0.5} strokeWidth="2.5" />
      ))}
      <path d="M10 140c12-10 22 10 35 0s23 10 35 0" fill="none" stroke={T} strokeWidth="2.5" />
      <path d="M10 152c12-10 22 10 35 0s23 10 35 0" fill="none" stroke={FAINT} strokeWidth="2.5" />
    </>
  ),
};

export function FormatArt({ id, size = 90, label }: { id: string; size?: number; label?: string }) {
  return (
    <svg
      viewBox="0 0 90 160"
      width={size}
      height={(size * 160) / 90}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className="shrink-0"
    >
      <rect x="0.5" y="0.5" width="89" height="159" rx="8" fill="var(--color-canvas)" stroke="var(--color-line-strong)" />
      {ART[id]}
    </svg>
  );
}

export const FORMAT_ART_IDS = Object.keys(ART);
