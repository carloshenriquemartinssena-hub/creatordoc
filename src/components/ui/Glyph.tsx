import type { IdeaStatus } from "@/services/repos/ideas";
import type { ModuleStatus } from "@/app/modules";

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
