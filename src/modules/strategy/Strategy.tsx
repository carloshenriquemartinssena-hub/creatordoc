import { useState } from "react";
import { Plus } from "lucide-react";
import { navigate, useRoute } from "@/app/router";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/layouts/PageHeader";
import { cn } from "@/lib/cn";
import { GapsView } from "./GapsView";
import { SeriesDialog } from "./SeriesDialog";
import { SeriesList } from "./SeriesList";
import { SeriesView } from "./SeriesView";

/**
 * Content Strategy: series plans and the gap finder (docs/adr/0009).
 * Routes: #/strategy (series), #/strategy/gaps, #/strategy/series:<id>.
 */
export function Strategy() {
  const route = useRoute();
  const [creating, setCreating] = useState(false);
  const item = route.item ?? "";

  if (item.startsWith("series:")) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <SeriesView key={item} id={item.slice("series:".length)} />
      </div>
    );
  }

  const tab = item === "gaps" ? "gaps" : "series";
  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader title="Content Strategy">
        {tab === "series" && (
          <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setCreating(true)}>
            Nova série
          </Button>
        )}
      </PageHeader>
      <nav aria-label="Seções" className="flex gap-4 border-b border-line px-6">
        {(
          [
            ["series", "Séries"],
            ["gaps", "Lacunas"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? "page" : undefined}
            onClick={() => navigate({ module: "strategy", item: id === "gaps" ? "gaps" : undefined })}
            className={cn(
              "-mb-px h-9 border-b-2 text-sm transition-colors",
              tab === id ? "border-tally text-ink" : "border-transparent text-ink-muted hover:text-ink",
            )}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className="min-h-0 flex-1 overflow-y-auto">{tab === "gaps" ? <GapsView /> : <SeriesList onNew={() => setCreating(true)} />}</div>
      <SeriesDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}
