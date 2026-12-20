import { useQuery } from "@tanstack/react-query";
import { Layers, Plus } from "lucide-react";
import { qk } from "@/app/queries";
import { navigate } from "@/app/router";
import { useSession } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { PlatformMark } from "@/components/ui/Glyph";
import { fmt } from "@/lib/time";
import { formatLabel } from "@/services/repos/content";
import { listSeriesPlans, SERIES_STATUS_LABEL, type SeriesStatus, type SeriesSummary } from "@/services/repos/series";

/** Lit while the series runs, half while paused, a ring once finished. */
export function SeriesStatusGlyph({ status, size = 14 }: { status: SeriesStatus; size?: number }) {
  const c = size / 2;
  const r = size / 2 - 1.5;
  if (status === "active")
    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={c} cy={c} r={r} fill="var(--color-tally)" />
      </svg>
    );
  if (status === "paused")
    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={c} cy={c} r={r} fill="none" stroke="var(--color-ink-muted)" strokeWidth="1.5" />
        <path d={`M${c - 1.6} ${c - 2.2}v4.4M${c + 1.6} ${c - 2.2}v4.4`} stroke="var(--color-ink-muted)" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <circle cx={c} cy={c} r={r} fill="none" stroke="var(--color-ink-faint)" strokeWidth="1.5" />
    </svg>
  );
}

function Progress({ s }: { s: SeriesSummary }) {
  const parts: string[] = [];
  parts.push(s.episodes ? `${s.published} de ${fmt.count(s.episodes, "episódio", "episódios")} publicados` : "sem episódios");
  if (s.pendingIdeas) parts.push(fmt.count(s.pendingIdeas, "ideia", "ideias"));
  return <span className="truncate text-xs text-ink-muted">{parts.join(" · ")}</span>;
}

export function SeriesList({ onNew }: { onNew: () => void }) {
  const session = useSession();
  const list = useQuery({ queryKey: [...qk.strategy, "series"], queryFn: () => listSeriesPlans(session), staleTime: 0 });
  if (list.isLoading) return null;
  const rows = list.data ?? [];
  if (!rows.length) {
    return (
      <div className="max-w-[560px] px-8 py-12">
        <Layers size={22} className="text-tally" />
        <h2 className="condensed mt-3 text-[20px] font-semibold">Planeje séries de conteúdo</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          Uma série reúne episódios com o mesmo objetivo e público. Os episódios são os cartões do Production Board; as ideias guardadas
          para a série aparecem como próximos episódios possíveis. Com uma cadência definida, o IMUNIXX avisa quando a sequência atrasa.
        </p>
        <Button variant="primary" className="mt-5" icon={<Plus size={14} />} onClick={onNew}>
          Nova série
        </Button>
      </div>
    );
  }
  return (
    <div className="max-w-[920px] px-6 py-5">
      <ul className="space-y-px">
        {rows.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => navigate({ module: "strategy", item: `series:${s.id}` })}
              className="grid h-10 w-full grid-cols-[18px_minmax(0,1fr)_120px_minmax(0,220px)_110px] items-center gap-3 rounded-ctl px-2 text-left text-sm hover:bg-hover max-md:flex max-md:h-auto max-md:flex-wrap max-md:items-center max-md:gap-x-3 max-md:gap-y-0.5 max-md:py-2"
            >
              <SeriesStatusGlyph status={s.status} />
              <span className="flex min-w-0 items-baseline gap-2 max-md:w-[calc(100%-30px)]">
                <span className="truncate">{s.name}</span>
                {s.status !== "active" && <span className="shrink-0 text-xs text-ink-faint">{SERIES_STATUS_LABEL[s.status]}</span>}
              </span>
              <span className="flex items-center gap-1.5 text-xs text-ink-muted max-md:ml-[30px]">
                {s.platform && <PlatformMark platform={s.platform} />}
                {s.platform ? (s.format ? formatLabel(s.platform, s.format) : "") : ""}
              </span>
              <Progress s={s} />
              <span className="text-right text-xs text-ink-faint tabular max-md:text-left">
                {s.nextScheduledAt ? `próximo ${fmt.dateShort(s.nextScheduledAt)}` : s.lastPublishedAt ? `último ${fmt.dateShort(s.lastPublishedAt)}` : ""}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
