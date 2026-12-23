import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, Clapperboard, Flame, Lightbulb, Minus, Plus, ScanSearch, Sparkles, Upload } from "lucide-react";
import { openDialog } from "@/app/actions";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useApp } from "@/app/session-context";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { Avatar } from "@/components/ui/Avatar";
import { RecapDialog } from "@/modules/recap/RecapDialog";
import { addDays, fmt, localDate, parseLocalDate } from "@/lib/time";
import { allActiveDates } from "@/services/repos/activities";
import { createContent, PLATFORM_LABEL, PLATFORMS, type Platform } from "@/services/repos/content";
import { createIdea } from "@/services/repos/ideas";
import { getProfile, saveProfile } from "@/services/repos/profile";
import { durationLabel, preflightPulse, waitingIdea, weekProgress, windowStatus } from "@/services/repos/today";
import { windowLabel } from "@/services/bestTimes";
import { buildSuggestions, KIND_LABEL, suggestionNotes, type Suggestion } from "@/services/suggestions";
import { storeBestPlatform, storedBestPlatform, useBestTimes, windowsOn } from "@/modules/calendar/BestTimes";
import { streaks } from "@/modules/overview/heatmap";
import { FirstSteps } from "@/modules/overview/Panel";

const WEEKDAY_LETTER = ["D", "S", "T", "Q", "Q", "S", "S"];
const DEFAULT_GOAL = 3;

function greeting(hour: number): string {
  if (hour < 5) return "Boa madrugada.";
  if (hour < 12) return "Bom dia.";
  if (hour < 18) return "Boa tarde.";
  return "Boa noite.";
}

/** One card of the screen: rounded, raised, entering in turn. */
function Card({ className, delay = 0, children, label }: { className?: string; delay?: number; children: React.ReactNode; label: string }) {
  return (
    <section aria-label={label} className={cn("today-card rounded-[22px] bg-raised p-6 max-md:p-5", className)} style={{ animationDelay: `${delay}ms` }}>
      {children}
    </section>
  );
}

function CardLink({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="group inline-flex min-h-[36px] items-center gap-1.5 text-sm font-semibold text-tally hover:brightness-110">
      {children}
      <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" aria-hidden />
    </button>
  );
}

// ─── Idea of the day ──────────────────────────────────────────────────────

function IdeaHero() {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const profile = useQuery({ queryKey: qk.profile, queryFn: () => getProfile(session) });
  const dismissed = useMemo(() => new Set(settings["suggestions.dismissed"]), [settings]);
  const day = localDate(session.now());
  const list = useMemo(
    () => (profile.data ? buildSuggestions({ profile: profile.data, day, page: 0, count: 12, dismissed }) : []),
    [profile.data, day, dismissed],
  );
  const [i, setI] = useState(0);
  const [done, setDone] = useState<Record<string, "saved" | "script">>({});
  const s: Suggestion | undefined = list.length ? list[i % list.length] : undefined;

  if (profile.isSuccess && !s) {
    return (
      <Card label="Ideia do dia" className="today-hero flex flex-col gap-4 bg-tally text-tally-ink lg:col-span-2">
        <span className="text-xs font-semibold tracking-wide">Ideia do dia</span>
        <h2 className="condensed max-w-[620px] text-[30px] leading-[1.12] font-semibold tracking-[-0.02em] max-md:text-[24px]">
          Conte o seu nicho e o IMUNIXX traz uma ideia nova todo dia.
        </h2>
        <div className="mt-auto">
          <button type="button" onClick={() => navigate({ module: "settings", item: "profile" })} className="today-btn min-h-[46px] rounded-[14px] bg-tally-ink px-5 text-[15px] font-semibold text-tally">
            Contar o meu nicho
          </button>
        </div>
      </Card>
    );
  }
  if (!s) return <div className="min-h-[290px] rounded-[22px] bg-raised lg:col-span-2" aria-hidden />;

  async function save() {
    if (!s) return;
    try {
      const id = await createIdea(session, { title: s.title, description: suggestionNotes(s), category: s.subject });
      setDone((d) => ({ ...d, [s.key]: "saved" }));
      await invalidate("ideas", "activities", "stats");
      toast.ok("Guardada no IdeaVault", { label: "Abrir", run: () => navigate({ module: "ideavault", item: id }) });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function script() {
    if (!s) return;
    try {
      const id = await createContent(session, { title: s.title, description: suggestionNotes(s), stage: "approved" });
      setDone((d) => ({ ...d, [s.key]: "script" }));
      await invalidate("content", "activities", "stats");
      navigate({ module: "production", item: id });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const state = done[s.key];
  return (
    <Card label="Ideia do dia" className="today-hero relative flex min-h-[290px] flex-col gap-4 overflow-hidden bg-tally text-tally-ink lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-semibold tracking-wide tabular">
          Ideia do dia · {(i % list.length) + 1} de {list.length}
        </span>
        <span className="rounded-full bg-tally-ink/10 px-2.5 py-1 text-xs font-semibold">
          {KIND_LABEL[s.kind]} · {s.format}
        </span>
      </div>
      <h2 key={s.key} className="today-swap condensed max-w-[680px] text-[34px] leading-[1.1] font-semibold tracking-[-0.02em] max-md:text-[25px]">
        {s.title}
      </h2>
      <p key={`${s.key}-hook`} className="today-swap max-w-[620px] text-[15px] leading-relaxed text-tally-ink/80">
        <span className="font-semibold">Abertura:</span> {s.hook}
      </p>
      <div className="mt-auto flex flex-wrap gap-2.5">
        <button type="button" onClick={() => void script()} className="today-btn inline-flex min-h-[46px] items-center gap-2 rounded-[14px] bg-tally-ink px-5 text-[15px] font-semibold text-tally">
          {state === "script" ? <Check size={16} aria-hidden /> : <Clapperboard size={16} aria-hidden />}
          Virar roteiro
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={state === "saved"}
          className="today-btn inline-flex min-h-[46px] items-center gap-2 rounded-[14px] bg-tally-ink/10 px-4 text-[15px] font-semibold disabled:opacity-70"
        >
          {state === "saved" ? <Check size={16} aria-hidden /> : <Lightbulb size={16} aria-hidden />}
          {state === "saved" ? "No IdeaVault" : "Guardar no IdeaVault"}
        </button>
        <button type="button" onClick={() => setI(i + 1)} className="today-btn inline-flex min-h-[46px] items-center gap-1.5 rounded-[14px] px-4 text-[15px] font-semibold hover:bg-tally-ink/10">
          Outra ideia <ArrowRight size={16} aria-hidden />
        </button>
      </div>
    </Card>
  );
}

// ─── Best time today ──────────────────────────────────────────────────────

function BestTimeCard() {
  const { session } = useApp();
  const [platform, setPlatform] = useState<Platform>(() => storedBestPlatform() ?? "youtube");
  const best = useBestTimes(platform);
  const now = new Date(session.now());
  const today = localDate(now);
  const { study, own } = windowsOn(best, today);
  const windows = own.length ? own.map((o) => o.window) : study;
  const status = windowStatus(windows, now.getHours() * 60 + now.getMinutes());
  // One bar per hour from 6h to 23h: tall inside a best window (no other meaning).
  const bars = Array.from({ length: 18 }, (_, k) => {
    const m = (6 + k) * 60 + 30;
    return windows.some(([a, b]) => m >= a && m < b);
  });
  const nowBar = now.getHours() - 6;
  const next = status.kind === "over" || status.kind === "none" ? nextDayWith(best, today) : null;

  return (
    <Card label="Melhor horário hoje" delay={60} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span className="text-sm whitespace-nowrap text-ink-muted">Melhor horário hoje</span>
        <div role="radiogroup" aria-label="Plataforma" className="flex gap-1">
          {PLATFORMS.map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={platform === p}
              onClick={() => {
                setPlatform(p);
                storeBestPlatform(p);
              }}
              className={cn("min-h-[28px] rounded-full px-2.5 text-[11.5px] font-semibold transition-colors", platform === p ? "bg-tally-soft text-tally" : "text-ink-faint hover:text-ink-muted")}
            >
              {PLATFORM_LABEL[p]}
            </button>
          ))}
        </div>
      </div>
      {status.kind === "none" || status.kind === "over" ? (
        <>
          <div className="condensed text-[40px] leading-none font-semibold tracking-[-0.02em]">{status.kind === "over" ? "Já passou" : "Dia mais fraco"}</div>
          <p className="text-sm text-ink-muted">
            {next ? `Próxima janela: ${next.day}, ${windowLabel(next.window)}.` : "Sem janela marcada para esta plataforma."}
          </p>
        </>
      ) : (
        <>
          <div className="condensed text-[52px] leading-none font-semibold tracking-[-0.03em] tabular max-md:text-[44px]">{windowLabel(status.window)}</div>
          <p className={cn("text-sm", status.kind === "open" ? "font-semibold text-tally" : "text-ink-muted")}>
            {status.kind === "open" ? `Aberta agora · fecha em ${durationLabel(status.leftMinutes)}` : `Abre em ${durationLabel(status.inMinutes)}`}
            {own.length > 0 && <span className="font-normal text-ink-muted"> · ★ seu melhor</span>}
          </p>
        </>
      )}
      <div className="mt-1 flex h-14 items-end gap-[3px]" aria-hidden>
        {bars.map((on, k) => (
          <span
            key={k}
            className={cn("today-bar flex-1 rounded-[4px]", on ? "bg-tally" : "bg-active", k === nowBar && "outline-2 outline-offset-1 outline-ink-faint")}
            style={{ height: on ? "92%" : "28%", animationDelay: `${120 + k * 18}ms` }}
          />
        ))}
      </div>
      <div className="flex justify-between text-[11px] text-ink-faint tabular" aria-hidden>
        <span>6h</span>
        <span>14h</span>
        <span>23h</span>
      </div>
      <div className="mt-auto">
        <CardLink onClick={() => navigate({ module: "calendar" })}>Ver no calendário</CardLink>
      </div>
    </Card>
  );
}

function nextDayWith(best: ReturnType<typeof useBestTimes>, today: string) {
  for (let k = 1; k <= 7; k++) {
    const d = localDate(addDays(parseLocalDate(today), k));
    const { study, own } = windowsOn(best, d);
    const w = own[0]?.window ?? study[0];
    if (w) return { day: k === 1 ? "amanhã" : fmt.weekday(parseLocalDate(d)), window: w };
  }
  return null;
}

// ─── Creator Preflight ────────────────────────────────────────────────────

function PreflightCard() {
  const { session } = useApp();
  const q = useQuery({ queryKey: [...qk.preflight, "pulse"], queryFn: () => preflightPulse(session) });
  const p = q.data;
  const pct = p && p.total ? Math.round((p.handled / p.total) * 100) : 0;
  const C = 2 * Math.PI * 44;
  const diff = p && p.problemsBefore != null ? p.problemsBefore - p.problems : null;
  return (
    <Card label="Creator Preflight" delay={120} className="flex items-center gap-5">
      {p ? (
        <>
          <svg role="img" aria-label={`${p.handled} de ${p.total} pontos resolvidos`} width="108" height="108" viewBox="0 0 108 108" className="shrink-0">
            <circle cx="54" cy="54" r="44" fill="none" stroke="var(--color-active)" strokeWidth="10" />
            <circle
              className="today-ring"
              cx="54"
              cy="54"
              r="44"
              fill="none"
              stroke="var(--color-ok)"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - pct / 100)}
              transform="rotate(-90 54 54)"
              style={{ ["--ring-from" as string]: C }}
            />
            <text x="54" y="52" textAnchor="middle" fontSize="24" fontWeight="650" fill="var(--color-ink)">
              {p.handled}/{p.total}
            </text>
            <text x="54" y="70" textAnchor="middle" fontSize="11" fill="var(--color-ink-muted)">
              resolvidos
            </text>
          </svg>
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-sm text-ink-muted">Creator Preflight</span>
            <span className="condensed text-[20px] leading-tight font-semibold">
              {diff != null && diff > 0
                ? `${diff} ${diff === 1 ? "problema" : "problemas"} a menos que na análise anterior`
                : p.problems === 0
                  ? "Nenhum problema objetivo"
                  : `${p.problems} ${p.problems === 1 ? "problema" : "problemas"} para corrigir`}
            </span>
            <span className="truncate text-sm text-ink-muted">{p.title}</span>
            <CardLink onClick={() => navigate({ module: "preflight", item: p.reviewId })}>Abrir análise</CardLink>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-2">
          <span className="flex items-center gap-2 text-sm text-ink-muted">
            <ScanSearch size={15} aria-hidden /> Creator Preflight
          </span>
          <span className="condensed text-[20px] leading-tight font-semibold">Analise o vídeo antes de postar</span>
          <span className="text-sm text-ink-muted">Título, descrição, gancho e capa, com o que corrigir e por quê.</span>
          <CardLink onClick={() => navigate({ module: "preflight" })}>Fazer a primeira análise</CardLink>
        </div>
      )}
    </Card>
  );
}

// ─── Week goal ────────────────────────────────────────────────────────────

function WeekCard() {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const profile = useQuery({ queryKey: qk.profile, queryFn: () => getProfile(session) });
  const goal = profile.data?.postsPerWeek ?? DEFAULT_GOAL;
  const weekStartsOn = settings["general.weekStartsOn"];
  const w = useQuery({ queryKey: [...qk.activities, "week", weekStartsOn, goal], queryFn: () => weekProgress(session, weekStartsOn, goal) });
  const reached = w.data && w.data.published >= goal;

  async function setGoal(n: number) {
    try {
      await saveProfile(session, { postsPerWeek: Math.min(21, Math.max(1, n)) });
      await invalidate("profile");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const left = w.data ? goal - w.data.published : goal;
  return (
    <Card label="Meta da semana" delay={180} className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-ink-muted">Meta da semana</span>
        <span className="flex items-center gap-1">
          <button type="button" aria-label="Diminuir a meta" onClick={() => void setGoal(goal - 1)} className="grid size-8 place-items-center rounded-full text-ink-faint hover:bg-hover hover:text-ink">
            <Minus size={14} />
          </button>
          <span className="condensed text-[20px] font-semibold tabular">
            {w.data?.published ?? 0}
            <span className="text-ink-faint"> / {goal}</span>
          </span>
          <button type="button" aria-label="Aumentar a meta" onClick={() => void setGoal(goal + 1)} className="grid size-8 place-items-center rounded-full text-ink-faint hover:bg-hover hover:text-ink">
            <Plus size={14} />
          </button>
        </span>
      </div>
      <ol className="grid grid-cols-7 gap-2">
        {(w.data?.days ?? []).map((d, k) => (
          <li key={d.date} className="flex flex-col items-center gap-1.5">
            <span
              className={cn(
                "today-day grid aspect-square w-full place-items-center rounded-[10px] text-xs font-bold",
                d.published ? "bg-ok text-canvas" : d.isToday ? "bg-tally text-tally-ink" : d.active ? "bg-tally-soft" : "bg-active",
              )}
              style={{ animationDelay: `${220 + k * 40}ms` }}
            >
              {d.published ? <Check size={14} strokeWidth={3} aria-hidden /> : ""}
            </span>
            <span className={cn("text-[11px]", d.isToday ? "font-semibold text-ink" : "text-ink-faint")}>{WEEKDAY_LETTER[parseLocalDate(d.date).getDay()]}</span>
            <span className="sr-only">
              {fmt.weekday(parseLocalDate(d.date))}: {d.published ? `${d.published} publicado` : d.active ? "trabalhou" : "nada"}
            </span>
          </li>
        ))}
      </ol>
      <span className={cn("text-sm", reached ? "font-semibold text-ok" : "text-ink-muted")}>
        {reached ? (
          <span className="today-cheer inline-flex items-center gap-1.5">
            <Sparkles size={15} aria-hidden /> Semana fechada! Tudo que vier agora é bônus.
          </span>
        ) : left === 1 ? (
          "Mais 1 publicação e você fecha a semana."
        ) : (
          `Faltam ${left} publicações para fechar a semana.`
        )}
      </span>
    </Card>
  );
}

// ─── IdeaVault ────────────────────────────────────────────────────────────

function WaitingIdeaCard() {
  const { session } = useApp();
  const q = useQuery({ queryKey: [...qk.ideas, "waiting"], queryFn: () => waitingIdea(session) });
  const idea = q.data;
  return (
    <Card label="Do seu IdeaVault" delay={240} className="flex flex-col gap-2.5">
      <span className="flex items-center gap-2 text-sm text-ink-muted">
        <Lightbulb size={15} aria-hidden /> Do seu IdeaVault
      </span>
      {idea ? (
        <>
          <span className="condensed text-[20px] leading-tight font-semibold">“{idea.title}”</span>
          <span className="text-sm text-ink-muted">
            {idea.favorite ? "Uma favorita sua, " : "Você guardou e "}parada há {idea.days} dias. Que tal tirar do papel?
          </span>
          <div className="mt-auto">
            <CardLink onClick={() => navigate({ module: "ideavault", item: idea.id })}>Retomar ideia</CardLink>
          </div>
        </>
      ) : (
        <>
          <span className="condensed text-[20px] leading-tight font-semibold">Nenhuma ideia esquecida</span>
          <span className="text-sm text-ink-muted">Ideias paradas há mais de uma semana voltam aqui para você não perder nenhuma.</span>
          <div className="mt-auto">
            <CardLink onClick={() => openDialog("new-idea")}>Anotar uma ideia</CardLink>
          </div>
        </>
      )}
    </Card>
  );
}

// ─── The screen ───────────────────────────────────────────────────────────

export function Today() {
  const { session } = useApp();
  const profile = useQuery({ queryKey: qk.profile, queryFn: () => getProfile(session) });
  const [recapOpen, setRecapOpen] = useState(false);
  const first = profile.data?.displayName.split(" ")[0] ?? "";
  const now = new Date(session.now());
  const active = useQuery({ queryKey: [...qk.activities, "active-dates"], queryFn: () => allActiveDates(session) });
  const streak = streaks(active.data ?? [], now);
  const milestone = [7, 14, 30, 60, 100, 365].includes(streak.current);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-5 px-10 pt-9 pb-14 max-md:px-4 max-md:pt-5 max-md:pb-10">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-center gap-4">
            {profile.data?.avatar && <Avatar src={profile.data.avatar} name={profile.data.displayName} size={56} className="max-md:hidden" />}
            <div>
              <div className="text-[13px] text-ink-muted first-letter:uppercase">{fmt.longDay(now)}</div>
              <h1 className="condensed mt-1 text-[40px] leading-[1.08] font-semibold tracking-[-0.025em] max-md:text-[28px]">
                {first ? `${greeting(now.getHours()).slice(0, -1)}, ${first}.` : greeting(now.getHours())} <span className="text-tally">Bora criar?</span>
              </h1>
            </div>
          </div>
          <div
            className={cn("flex items-center gap-2.5 rounded-full bg-raised px-4 py-2.5", milestone && "today-glow")}
            title={streak.best > streak.current ? `Seu recorde: ${streak.best} dias` : undefined}
          >
            <Flame size={20} className={streak.current ? "text-[#ff7a45]" : "text-ink-faint"} fill={streak.current ? "currentColor" : "none"} aria-hidden />
            <span className="condensed text-[18px] font-semibold tabular">
              {streak.current} {streak.current === 1 ? "dia" : "dias"}
            </span>
            <span className="text-[13px] text-ink-muted max-sm:hidden">{streak.current ? "criando seguido" : "comece hoje a sua sequência"}</span>
          </div>
        </header>

        <div className="grid gap-5 lg:grid-cols-3">
          <IdeaHero />
          <BestTimeCard />
        </div>
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          <PreflightCard />
          <WeekCard />
          <WaitingIdeaCard />
        </div>

        <FirstSteps />

        <section
          aria-label="Meu mês no IMUNIXX"
          className="today-card relative flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-[20px] px-6 py-5"
          style={{ animationDelay: "260ms", background: "radial-gradient(120% 180% at 100% 0%, rgb(245 184 61 / 0.35), transparent 60%), var(--color-raised)" }}
        >
          <div className="flex min-w-[240px] flex-1 items-center gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-tally text-tally-ink">
              <Sparkles size={22} aria-hidden />
            </span>
            <div className="flex flex-col gap-0.5">
              <span className="font-semibold">Meu mês no IMUNIXX</span>
              <span className="text-sm text-ink-muted">Seu mês em um cartão para os stories: publicações, dias criando, horas e sequência. Mostre a sua dedicação!</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRecapOpen(true)}
            className="today-btn inline-flex min-h-[46px] items-center gap-2 rounded-[14px] bg-tally px-5 text-[15px] font-semibold text-tally-ink"
          >
            Gerar o meu cartão
          </button>
        </section>
        <RecapDialog open={recapOpen} onClose={() => setRecapOpen(false)} />

        <section
          aria-label="Do vídeo ao post"
          className="today-card flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-dashed border-line-strong px-6 py-5"
          style={{ animationDelay: "300ms" }}
        >
          <div className="flex min-w-[240px] flex-1 flex-col gap-1">
            <span className="font-semibold">Do vídeo ao post em 4 toques</span>
            <span className="text-sm text-ink-muted">Escolha o vídeo: título, descrição, hashtags e capa saem prontos para copiar.</span>
          </div>
          <button
            type="button"
            onClick={() => openDialog("quick-create")}
            className="today-btn inline-flex min-h-[46px] items-center gap-2 rounded-[14px] border border-tally px-5 text-[15px] font-semibold text-tally hover:bg-tally-soft"
          >
            <Upload size={16} aria-hidden /> Escolher vídeo
          </button>
        </section>
      </div>
    </div>
  );
}
