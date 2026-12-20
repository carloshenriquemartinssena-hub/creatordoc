import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Network, Plus, ScanSearch } from "lucide-react";
import { qk } from "@/app/queries";
import { navigate, useRoute } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { PlatformMark, StageGlyph } from "@/components/ui/Glyph";
import { PageHeader } from "@/layouts/PageHeader";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/time";
import { formatLabel, STAGE_LABEL, type Stage } from "@/services/repos/content";
import { awaitingReview, listReviews, REVIEW_STATE_LABEL, reviewsFor, type ReviewState, type ReviewSummary } from "@/services/repos/preflight";
import { NewReviewDialog, type NewReviewPreset } from "./NewReviewDialog";
import { ReviewView } from "./ReviewView";
import { ViralWeb } from "@/modules/viralweb/ViralWeb";

/** Route item of The Viral Web inside the Preflight (#/preflight/viral-web). */
export const VIRAL_WEB = "viral-web";

const live = { staleTime: 0 } as const;

/** One glyph per state, in the tally language: lit only when approved. */
export function ReviewStateGlyph({ state, size = 14 }: { state: ReviewState; size?: number }) {
  const r = size / 2 - 1.5;
  const c = size / 2;
  switch (state) {
    case "approved":
      return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
          <circle cx={c} cy={c} r={r} fill="var(--color-tally)" />
          <path d={`M${c - 2.6} ${c}l1.8 1.8 3.4-3.6`} stroke="var(--color-tally-ink)" strokeWidth="1.5" fill="none" strokeLinecap="round" />
        </svg>
      );
    case "issues":
      return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
          <circle cx={c} cy={c} r={r} fill="none" stroke="var(--color-danger)" strokeWidth="1.5" />
          <path d={`M${c} ${c - 2.6}v3`} stroke="var(--color-danger)" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx={c} cy={c + 2.4} r="0.85" fill="var(--color-danger)" />
        </svg>
      );
    case "draft":
      return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
          <circle cx={c} cy={c} r={r} fill="none" stroke="var(--color-ink-faint)" strokeWidth="1.5" strokeDasharray="2 2" />
        </svg>
      );
    case "partial":
      return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
          <circle cx={c} cy={c} r={r} fill="none" stroke="var(--color-ink-muted)" strokeWidth="1.5" />
          <path d={`M${c} ${c - r}a${r} ${r} 0 0 1 0 ${2 * r}z`} fill="var(--color-ink-muted)" />
        </svg>
      );
    default:
      return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
          <circle cx={c} cy={c} r={r} fill="none" stroke={state === "ready" ? "var(--color-tally)" : "var(--color-ink-muted)"} strokeWidth="1.5" />
        </svg>
      );
  }
}

function Counts({ r }: { r: ReviewSummary }) {
  if (r.runCount === 0) return <span className="text-ink-faint">nunca avaliada</span>;
  const parts: string[] = [];
  if (r.open.objective) parts.push(fmt.count(r.open.objective, "problema", "problemas"));
  if (r.open.opportunity) parts.push(fmt.count(r.open.opportunity, "oportunidade", "oportunidades"));
  if (r.open.subjective) parts.push(fmt.count(r.open.subjective, "sugestão", "sugestões"));
  return <span className="text-ink-faint">{parts.length ? parts.join(" · ") : "nada em aberto"}</span>;
}

function ReviewRow({ r }: { r: ReviewSummary }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => navigate({ module: "preflight", item: r.id })}
        className="grid h-9 w-full grid-cols-[18px_minmax(0,1fr)_auto_150px_96px] items-center gap-3 rounded-ctl px-2 text-left text-sm hover:bg-hover max-md:flex max-md:h-auto max-md:flex-wrap max-md:items-center max-md:gap-x-3 max-md:gap-y-0.5 max-md:py-2"
      >
        <ReviewStateGlyph state={r.state} />
        <span className="flex min-w-0 items-center gap-2 max-md:w-[calc(100%-30px)]">
          <span className={cn("truncate", !r.subjectExists && "text-ink-faint line-through")}>{r.title}</span>
          {r.subjectType === "idea" && <span className="shrink-0 text-xs text-ink-faint">ideia</span>}
        </span>
        <span className="flex items-center gap-1.5 text-xs text-ink-muted max-md:ml-[30px]">
          <PlatformMark platform={r.platform} />
          {r.format ? formatLabel(r.platform, r.format) : ""}
        </span>
        <span className="truncate text-xs">
          <span className="text-ink-muted">{REVIEW_STATE_LABEL[r.state]}</span>
          {r.state !== "approved" && r.state !== "draft" && (
            <>
              {" · "}
              <Counts r={r} />
            </>
          )}
        </span>
        <span className="text-right text-xs text-ink-faint tabular max-md:text-left">{fmt.relative(r.updatedAt)}</span>
      </button>
    </li>
  );
}

function Dashboard({ onNew }: { onNew: (p?: NewReviewPreset) => void }) {
  const { session } = useApp();
  const reviews = useQuery({ queryKey: [...qk.preflight, "list"], queryFn: () => listReviews(session), ...live });
  const waiting = useQuery({ queryKey: [...qk.preflight, "awaiting"], queryFn: () => awaitingReview(session), ...live });
  const list = reviews.data ?? [];
  const active = list.filter((r) => r.state !== "approved");
  const approved = list.filter((r) => r.state === "approved");
  const waitingOnly = (waiting.data ?? []).filter((w) => !w.reviewId);

  if (reviews.isLoading) return null;
  if (list.length === 0 && waitingOnly.length === 0) {
    return (
      <div className="max-w-[560px] px-8 py-12">
        <ScanSearch size={22} className="text-tally" />
        <h2 className="condensed mt-3 text-[20px] font-semibold">Revise antes de publicar</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          O Creator Preflight confere título, descrição, roteiro, gancho e capa de um conteúdo para a plataforma escolhida. Cada achado
          vem com a evidência, o motivo e o que fazer. Funciona com o que você tiver: só o título já dá uma revisão parcial.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">Nada é publicado nem alterado sem você pedir.</p>
        <Button variant="primary" className="mt-5" icon={<Plus size={14} />} onClick={() => onNew()}>
          Nova revisão
        </Button>
      </div>
    );
  }

  return (
    <div className="max-w-[920px] space-y-8 px-6 py-5">
      {waitingOnly.length > 0 && (
        <section aria-labelledby="pf-wait">
          <h2 id="pf-wait" className="mb-1 text-sm font-semibold">
            Aguardando revisão
          </h2>
          <p className="mb-2 text-xs text-ink-faint">Conteúdos em Revisão ou Pronto para publicar que ainda não passaram pelo Preflight.</p>
          <ul className="space-y-px">
            {waitingOnly.map((w) => (
              <li key={w.id} className="grid h-9 grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-3 rounded-ctl px-2 text-sm hover:bg-hover">
                <StageGlyph stage={w.stage as Stage} />
                <span className="truncate">
                  {w.title} <span className="text-xs text-ink-faint">· {STAGE_LABEL[w.stage as Stage]}</span>
                </span>
                <Button size="sm" onClick={() => onNew({ subjectType: "content", subjectId: w.id })}>
                  Revisar
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {active.length > 0 && (
        <section aria-labelledby="pf-active">
          <h2 id="pf-active" className="mb-2 text-sm font-semibold">
            Em andamento
          </h2>
          <ul className="space-y-px">
            {active.map((r) => (
              <ReviewRow key={r.id} r={r} />
            ))}
          </ul>
        </section>
      )}
      {approved.length > 0 && (
        <section aria-labelledby="pf-approved">
          <h2 id="pf-approved" className="mb-2 text-sm font-semibold">
            Aprovadas
          </h2>
          <ul className="space-y-px">
            {approved.map((r) => (
              <ReviewRow key={r.id} r={r} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** "content:<id>" opens the latest review of that card, or offers to start one. */
function SubjectRedirect({ type, id, onNew }: { type: "content" | "idea"; id: string; onNew: (p: NewReviewPreset) => void }) {
  const { session } = useApp();
  const q = useQuery({ queryKey: [...qk.preflight, "for", type, id], queryFn: () => reviewsFor(session, type, id), ...live });
  useEffect(() => {
    if (!q.data) return;
    if (q.data[0]) navigate({ module: "preflight", item: q.data[0].id });
    else {
      navigate({ module: "preflight" });
      onNew({ subjectType: type, subjectId: id });
    }
  }, [q.data, type, id, onNew]);
  return null;
}

export function Preflight() {
  const route = useRoute();
  const [preset, setPreset] = useState<NewReviewPreset | null>(null);
  const item = route.item;
  const subject = item?.match(/^(content|idea):(.+)$/);

  return (
    <div className="flex h-full flex-col">
      {item === VIRAL_WEB ? (
        <ViralWeb />
      ) : !item || subject ? (
        <>
          <PageHeader title="Creator Preflight" meta="Revisão antes de publicar">
            <Button variant="ghost" data-tour="viral-web" icon={<Network size={14} />} onClick={() => navigate({ module: "preflight", item: VIRAL_WEB })}>
              The Viral Web
            </Button>
            <Button variant="primary" icon={<Plus size={14} />} onClick={() => setPreset({})}>
              Nova revisão
            </Button>
          </PageHeader>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <Dashboard onNew={(p) => setPreset(p ?? {})} />
          </div>
          {subject && <SubjectRedirect type={subject[1] as "content" | "idea"} id={subject[2]!} onNew={setPreset} />}
        </>
      ) : (
        <ReviewView id={item} />
      )}
      <NewReviewDialog preset={preset} onClose={() => setPreset(null)} />
    </div>
  );
}
