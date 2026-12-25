import { useQuery } from "@tanstack/react-query";
import { Clock } from "lucide-react";
import { qk } from "@/app/queries";
import { useSession } from "@/app/session-context";
import { PlatformMark } from "@/components/ui/Glyph";
import { cn } from "@/lib/cn";
import { ownBestTimes, studyWindows, windowLabel, type OwnBest, type Weekly } from "@/services/bestTimes";
import { PLATFORM_LABEL, PLATFORMS, type Platform } from "@/services/repos/content";

const KEY = "creatordoc.calendar.bestTimes";
const WEEKDAY = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** What the calendar draws: the study's windows and the person's own best blocks. */
export interface BestTimes {
  platform: Platform;
  windows: Weekly;
  own: OwnBest[];
}

export function storedBestPlatform(): Platform | null {
  const v = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
  if (v === "none") return null;
  return PLATFORMS.includes(v as Platform) ? (v as Platform) : "youtube";
}

export function storeBestPlatform(p: Platform | null) {
  localStorage.setItem(KEY, p ?? "none");
}

export function useBestTimes(platform: Platform | null): BestTimes | null {
  const session = useSession();
  const own = useQuery({
    queryKey: [...qk.publisher, "best-times", platform],
    queryFn: () => ownBestTimes(session, platform!),
    enabled: platform !== null,
  });
  if (!platform) return null;
  return { platform, windows: studyWindows(platform), own: own.data?.best ?? [] };
}

const dayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay() as keyof Weekly;

/** The windows of one calendar day (YYYY-MM-DD). */
export function windowsOn(best: BestTimes | null | undefined, date: string) {
  if (!best) return { study: [], own: [] };
  const d = dayOf(date);
  return { study: best.windows[d], own: best.own.filter((o) => o.weekday === d) };
}

/** The bar under the calendar toolbar: pick a platform; its best times show on the calendar. */
export function BestTimesBar({ value, onChange, best }: { value: Platform | null; onChange: (p: Platform | null) => void; best: BestTimes | null }) {
  const option = (active: boolean) =>
    cn("flex h-[24px] items-center gap-1.5 rounded-[4px] px-2 text-xs transition-colors max-md:h-[28px] max-md:px-2.5", active ? "bg-active text-ink" : "text-ink-faint hover:text-ink-muted");
  return (
    <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-4 py-1.5 text-xs max-md:px-3">
      <span className="flex items-center gap-1.5 text-ink-muted">
        <Clock size={13} className="text-tally" aria-hidden />
        Melhores horários
      </span>
      <div role="radiogroup" aria-label="Melhores horários de qual plataforma" className="flex rounded-ctl border border-line p-0.5 max-md:ml-auto">
        {PLATFORMS.map((p) => (
          <button key={p} type="button" role="radio" aria-checked={value === p} onClick={() => onChange(p)} className={option(value === p)}>
            <PlatformMark platform={p} muted={value !== p} />
            <span className="max-md:sr-only">{PLATFORM_LABEL[p]}</span>
          </button>
        ))}
        <button type="button" role="radio" aria-checked={value === null} onClick={() => onChange(null)} className={option(value === null)}>
          Ocultar
        </button>
      </div>
      {best && best.own.length > 0 && (
        <span className="text-ink-muted">
          <span className="font-medium text-ink">Seus melhores:</span>{" "}
          {best.own.map((o) => `${WEEKDAY[o.weekday]} ${windowLabel(o.window)}`).join(" · ")}
        </span>
      )}
    </div>
  );
}
