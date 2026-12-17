import type { IdeaStatus } from "@/services/repos/ideas";
import type { ModuleStatus } from "@/app/modules";
import {
  CONTENT_STATUS_LABEL,
  PLATFORM_LABEL,
  PRIORITY_LABEL,
  STAGE_LABEL,
  type ContentStatus,
  type Platform,
  type Priority,
  type Stage,
} from "@/services/repos/content";

/** Linear-style status glyphs: shape carries meaning, color reinforces it. */
export function IdeaStatusGlyph({ status, size = 14 }: { status: IdeaStatus; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 14 14", "aria-hidden": true } as const;
  switch (status) {
    case "new":
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="5.25" fill="none" stroke="var(--color-st-new)" strokeWidth="1.5" />
        </svg>
      );
    case "reviewing":
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="5.25" fill="none" stroke="var(--color-st-review)" strokeWidth="1.5" />
          <path d="M7 3.5 A3.5 3.5 0 0 1 7 10.5 Z" fill="var(--color-st-review)" />
        </svg>
      );
    case "approved":
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="6" fill="var(--color-st-approved)" />
          <path d="M4.4 7.2 6.2 9 9.7 5.2" fill="none" stroke="#10170f" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "converted":
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="6" fill="var(--color-st-converted)" />
          <path d="M4.5 7h5M7.6 4.9 9.7 7l-2.1 2.1" fill="none" stroke="#17111f" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "archived":
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="5.25" fill="none" stroke="var(--color-st-archived)" strokeWidth="1.5" />
          <path d="M5 5l4 4M9 5l-4 4" stroke="var(--color-st-archived)" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
  }
}

export function ModuleStatusGlyph({ status }: { status: ModuleStatus }) {
  if (status === "available") return null;
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-label={status === "building" ? "Em desenvolvimento" : "Planejado"}>
      {status === "building" ? (
        <>
          <circle cx="6" cy="6" r="4.5" fill="none" stroke="var(--color-ink-faint)" strokeWidth="1.3" />
          <path d="M6 3 A3 3 0 0 1 6 9 Z" fill="var(--color-ink-faint)" />
        </>
      ) : (
        <circle cx="6" cy="6" r="4.5" fill="none" stroke="var(--color-ink-faint)" strokeWidth="1.3" strokeDasharray="2.2 1.9" />
      )}
    </svg>
  );
}

// ─── Content ────────────────────────────────────────────────────────────────

/** Pie wedge from 12 o'clock, clockwise, for a fraction 0..1 of a circle. */
function wedge(f: number, cx = 7, cy = 7, r = 3.4): string {
  if (f >= 1) return `M${cx} ${cy - r}A${r} ${r} 0 1 1 ${cx - 0.001} ${cy - r}Z`;
  const a = f * 2 * Math.PI;
  const x = cx + r * Math.sin(a);
  const y = cy - r * Math.cos(a);
  return `M${cx} ${cy}L${cx} ${cy - r}A${r} ${r} 0 ${f > 0.5 ? 1 : 0} 1 ${x.toFixed(3)} ${y.toFixed(3)}Z`;
}

/**
 * Progress of a content item. Same metaphor as the heatmap: the card "exposes"
 * in amber as it moves toward publication (docs/DESIGN.md).
 */
const STAGE_FILL: Record<Stage, number> = {
  backlog: -1,
  approved: 0,
  scripting: 0.25,
  recording: 0.42,
  editing: 0.58,
  review: 0.75,
  ready: 0.9,
  published: 1,
};

function ProgressGlyph({ fill, size, label, cancelled }: { fill: number; size: number; label: string; cancelled?: boolean }) {
  const common = { width: size, height: size, viewBox: "0 0 14 14", role: "img", "aria-label": label } as const;
  if (cancelled) {
    return (
      <svg {...common}>
        <circle cx="7" cy="7" r="5.25" fill="none" stroke="var(--color-st-archived)" strokeWidth="1.5" />
        <path d="M5 5l4 4M9 5l-4 4" stroke="var(--color-st-archived)" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }
  if (fill >= 1) {
    return (
      <svg {...common}>
        <circle cx="7" cy="7" r="6" fill="var(--color-tally)" />
        <path d="M4.4 7.2 6.2 9 9.7 5.2" fill="none" stroke="var(--color-tally-ink)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle
        cx="7"
        cy="7"
        r="5.25"
        fill="none"
        stroke={fill < 0 ? "var(--color-ink-faint)" : fill === 0 ? "var(--color-ink-muted)" : "var(--color-exp-3)"}
        strokeWidth="1.5"
        strokeDasharray={fill < 0 ? "2.1 1.9" : undefined}
      />
      {fill > 0 && <path d={wedge(fill)} fill="var(--color-exp-3)" />}
    </svg>
  );
}

export function StageGlyph({ stage, size = 14 }: { stage: Stage; size?: number }) {
  return <ProgressGlyph fill={STAGE_FILL[stage]} size={size} label={STAGE_LABEL[stage]} />;
}

const STATUS_FILL: Record<ContentStatus, number> = {
  idea: -1,
  planned: 0,
  in_production: 0.42,
  in_review: 0.75,
  scheduled: 0.9,
  published: 1,
  cancelled: 0,
};

export function ContentStatusGlyph({ status, size = 14 }: { status: ContentStatus; size?: number }) {
  return (
    <ProgressGlyph
      fill={STATUS_FILL[status]}
      size={size}
      label={CONTENT_STATUS_LABEL[status]}
      cancelled={status === "cancelled"}
    />
  );
}

/** Linear-style signal bars; urgent is the one that lights up. */
export function PriorityGlyph({ priority, size = 14 }: { priority: Priority; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 14 14", role: "img", "aria-label": PRIORITY_LABEL[priority] } as const;
  if (priority === "urgent") {
    return (
      <svg {...common}>
        <rect x="1.5" y="1.5" width="11" height="11" rx="2.5" fill="var(--color-tally)" />
        <path d="M7 4v3.6" stroke="var(--color-tally-ink)" strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="7" cy="10" r="0.95" fill="var(--color-tally-ink)" />
      </svg>
    );
  }
  if (priority === "none") {
    return (
      <svg {...common}>
        {[2.5, 6.25, 10].map((x) => (
          <rect key={x} x={x} y="6.4" width="1.6" height="1.2" rx="0.4" fill="var(--color-ink-faint)" />
        ))}
      </svg>
    );
  }
  const level = priority === "low" ? 1 : priority === "medium" ? 2 : 3;
  return (
    <svg {...common}>
      {[0, 1, 2].map((i) => (
        <rect
          key={i}
          x={2 + i * 3.75}
          y={9.5 - i * 3}
          width="2.5"
          height={2.5 + i * 3}
          rx="0.6"
          fill={i < level ? "var(--color-ink-muted)" : "var(--color-line-strong)"}
        />
      ))}
    </svg>
  );
}

const PLATFORM_COLOR: Record<Platform, string> = {
  youtube: "var(--color-yt)",
  tiktok: "var(--color-tt)",
  instagram: "var(--color-ig)",
};

/** Small monochrome platform marks (not brand logos), tinted by platform. */
export function PlatformMark({ platform, size = 12, muted }: { platform: Platform; size?: number; muted?: boolean }) {
  const color = muted ? "var(--color-ink-faint)" : PLATFORM_COLOR[platform];
  const common = { width: size, height: size, viewBox: "0 0 12 12", role: "img", "aria-label": PLATFORM_LABEL[platform] } as const;
  switch (platform) {
    case "youtube":
      return (
        <svg {...common}>
          <rect x="0.75" y="2.25" width="10.5" height="7.5" rx="2.2" fill={color} />
          <path d="M5 4.4v3.2L7.7 6z" fill="var(--color-canvas)" />
        </svg>
      );
    case "tiktok":
      return (
        <svg {...common}>
          <path
            d="M6.6 1.2v6.3a1.9 1.9 0 1 1-1.9-1.9"
            fill="none"
            stroke={color}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path d="M6.6 1.4c.3 1.4 1.3 2.3 2.8 2.4" fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "instagram":
      return (
        <svg {...common}>
          <rect x="1.2" y="1.2" width="9.6" height="9.6" rx="2.8" fill="none" stroke={color} strokeWidth="1.4" />
          <circle cx="6" cy="6" r="2.1" fill="none" stroke={color} strokeWidth="1.4" />
          <circle cx="8.6" cy="3.4" r="0.7" fill={color} />
        </svg>
      );
  }
}
