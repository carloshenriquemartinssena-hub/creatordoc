import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Clapperboard, Infinity as InfinityIcon, Lightbulb, RefreshCw, Search, X } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate, useRoute } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { inputClass } from "@/components/ui/Field";
import { errorMessage, toast } from "@/components/ui/Toast";
import { PageHeader } from "@/layouts/PageHeader";
import { cn } from "@/lib/cn";
import { localDate } from "@/lib/time";
import { createContent } from "@/services/repos/content";
import { createIdea } from "@/services/repos/ideas";
import { getProfile, saveProfile } from "@/services/repos/profile";
import { saveSetting } from "@/services/repos/settings";
import { buildSuggestions, ideaOfTheDay, KIND_LABEL, subjectsOf, suggestionNotes, type Suggestion } from "@/services/suggestions";

const MAX_DISMISSED = 500;

function SuggestionRow({
  s,
  highlight,
  onSave,
  onContent,
  onDismiss,
}: {
  s: Suggestion;
  highlight?: boolean;
  onSave: () => void;
  onContent: () => void;
  onDismiss: () => void;
}) {
  const [open, setOpen] = useState(!!highlight);
  return (
    <li className={cn("border-b border-line py-4 last:border-b-0", highlight && "-mx-3 rounded-md border-b-0 bg-tally-soft px-3 md:-mx-4 md:px-4")}>
      {highlight && <p className="mb-1 text-xs font-medium text-tally">Ideia do dia</p>}
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] leading-snug font-semibold">{s.title}</h3>
          <p className="mt-1 text-sm text-ink-muted">
            <span className="text-ink-faint">Comece com: </span>“{s.hook}”
          </p>
        </div>
        <IconButton label="Não quero esta ideia" onClick={onDismiss} className="-mr-1.5 shrink-0">
          <X size={14} />
        </IconButton>
      </div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="mt-2 flex items-center gap-1 text-xs text-ink-muted hover:text-ink"
      >
        <ChevronDown size={13} className={cn("transition-transform", open && "rotate-180")} aria-hidden />
        Como fazer · {KIND_LABEL[s.kind]} · {s.format}
      </button>
      {open && (
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-[13px] text-ink-muted marker:text-ink-faint">
          {s.steps.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant={highlight ? "primary" : "secondary"} icon={<Lightbulb size={13} />} onClick={onSave}>
          Guardar no IdeaVault
        </Button>
        <Button size="sm" variant="ghost" icon={<Clapperboard size={13} />} onClick={onContent}>
          Virar conteúdo
        </Button>
      </div>
    </li>
  );
}

/** First visit without a niche: one field, saved to the profile everyone reads. */
function NicheForm() {
  const { session } = useApp();
  const invalidate = useInvalidate();
  const [niche, setNiche] = useState("");
  return (
    <form
      className="mx-auto max-w-[460px] py-12 text-center"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!niche.trim()) return;
        try {
          await saveProfile(session, { mainNiche: niche });
          await invalidate("profile");
        } catch (err) {
          toast.error(errorMessage(err));
        }
      }}
    >
      <InfinityIcon size={30} className="mx-auto text-tally" aria-hidden />
      <h2 className="mt-3 text-base font-semibold">Sobre o que é o seu conteúdo?</h2>
      <p className="mt-1 text-sm text-ink-muted">Com o seu nicho, o IMUNIXX monta ideias novas todo dia, com abertura e roteiro.</p>
      <div className="mt-5 flex gap-2 max-sm:flex-col">
        <input
          value={niche}
          onChange={(e) => setNiche(e.target.value)}
          aria-label="Seu nicho"
          placeholder="Ex.: culinária, finanças pessoais, maquiagem"
          className={cn(inputClass, "h-[36px]")}
        />
        <Button type="submit" variant="primary" className="h-[36px] shrink-0">
          Ver ideias
        </Button>
      </div>
      <p className="mt-3 text-xs text-ink-faint">Fica no seu perfil de criador (Settings → Perfil do criador), junto com o público e os formatos.</p>
    </form>
  );
}

export function Suggestions() {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const route = useRoute();
  const profile = useQuery({ queryKey: qk.profile, queryFn: () => getProfile(session) });
  const [topic, setTopic] = useState(route.item ?? "");
  const [draft, setDraft] = useState(route.item ?? "");
  const [page, setPage] = useState(0);
  const day = localDate(session.now());
  const dismissed = useMemo(() => new Set(settings["suggestions.dismissed"]), [settings]);

  // The palette opens this screen with a topic in the address.
  useEffect(() => {
    setTopic(route.item ?? "");
    setDraft(route.item ?? "");
    setPage(0);
  }, [route.item]);

  const p = profile.data;
  const today = p && !topic ? ideaOfTheDay({ profile: p, day, dismissed }) : null;
  const list = p ? buildSuggestions({ profile: p, topic, day, page, count: 6, dismissed }).filter((s) => s.key !== today?.key) : [];
  const subjects = p ? subjectsOf({ profile: p, topic }) : [];

  async function dismiss(s: Suggestion) {
    const next = [...settings["suggestions.dismissed"].filter((k) => k !== s.key), s.key].slice(-MAX_DISMISSED);
    await saveSetting(session, "suggestions.dismissed", next);
    await invalidate("settings");
    toast.ok("Ideia deixada de lado", {
      label: "Desfazer",
      run: async () => {
        await saveSetting(session, "suggestions.dismissed", next.filter((k) => k !== s.key));
        await invalidate("settings");
      },
    });
  }

  async function save(s: Suggestion) {
    try {
      const id = await createIdea(session, { title: s.title, description: suggestionNotes(s), category: s.subject });
      await invalidate("ideas", "activities", "stats");
      toast.ok("Guardada no IdeaVault", { label: "Abrir", run: () => navigate({ module: "ideavault", item: id }) });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function toContent(s: Suggestion) {
    try {
      const id = await createContent(session, { title: s.title, description: suggestionNotes(s), stage: "approved" });
      await invalidate("content", "activities", "stats");
      toast.ok("Conteúdo criado em Ideias aprovadas", { label: "Abrir", run: () => navigate({ module: "production", item: id }) });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const empty = p && !subjects.length;

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Ideias sem fim" />
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[760px] px-8 py-8 max-md:px-4 max-md:py-5">
          {empty ? (
            <NicheForm />
          ) : (
            <>
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  setTopic(draft.trim());
                  setPage(0);
                }}
              >
                <label className="relative min-w-0 flex-1">
                  <Search size={15} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-faint" aria-hidden />
                  <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    aria-label="Assunto das ideias"
                    placeholder="Sobre o que você quer falar?"
                    className={cn(inputClass, "h-[36px] pl-8")}
                  />
                </label>
                <Button type="submit" variant="primary" className="h-[36px] shrink-0">
                  Gerar
                </Button>
              </form>
              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-faint">
                {topic ? (
                  <>
                    Ideias sobre <span className="text-ink-muted">{topic}</span>
                    <button
                      type="button"
                      className="underline hover:text-ink"
                      onClick={() => {
                        setTopic("");
                        setDraft("");
                        setPage(0);
                        if (route.item) navigate({ module: "suggestions" });
                      }}
                    >
                      voltar para o meu nicho
                    </button>
                  </>
                ) : (
                  <>
                    Do seu perfil: <span className="text-ink-muted">{subjects.join(" · ")}</span>
                    {p?.audience && (
                      <>
                        {" "}
                        para <span className="text-ink-muted">{p.audience}</span>
                      </>
                    )}
                    <button type="button" className="underline hover:text-ink" onClick={() => navigate({ module: "settings", item: "profile" })}>
                      editar
                    </button>
                  </>
                )}
              </p>

              <ul className="mt-6">
                {today && page === 0 && (
                  <SuggestionRow s={today} highlight onSave={() => void save(today)} onContent={() => void toContent(today)} onDismiss={() => void dismiss(today)} />
                )}
                {list.map((s) => (
                  <SuggestionRow key={s.key} s={s} onSave={() => void save(s)} onContent={() => void toContent(s)} onDismiss={() => void dismiss(s)} />
                ))}
              </ul>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Button icon={<RefreshCw size={14} />} onClick={() => setPage(page + 1)}>
                  Mais ideias
                </Button>
                <span className="text-xs text-ink-faint">Amanhã a lista muda.</span>
              </div>
              <p className="mt-8 border-t border-line pt-4 text-xs leading-relaxed text-ink-faint">
                Cada ideia junta um ângulo que costuma prender a atenção (lista de erros, antes e depois, teste, opinião…) com o seu assunto. Elas
                são montadas no seu aparelho, sem internet e sem IA, a partir do seu perfil. São pontos de partida, não previsões de alcance: adapte ao
                seu jeito e ao que o seu público pede.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Overview: today's idea in one line, only once the profile has a niche. */
export function IdeaOfTheDayStrip() {
  const { session, settings } = useApp();
  const profile = useQuery({ queryKey: qk.profile, queryFn: () => getProfile(session) });
  const dismissed = useMemo(() => new Set(settings["suggestions.dismissed"]), [settings]);
  const idea = profile.data ? ideaOfTheDay({ profile: profile.data, day: localDate(session.now()), dismissed }) : null;
  if (!idea) return null;
  return (
    <button
      type="button"
      onClick={() => navigate({ module: "suggestions" })}
      className="group flex w-full items-center gap-3 rounded-md border border-line px-4 py-3 text-left transition-colors hover:border-tally/50 hover:bg-hover"
    >
      <InfinityIcon size={18} className="shrink-0 text-tally" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-ink-faint">Ideia do dia</span>
        <span className="block text-sm font-medium">{idea.title}</span>
      </span>
      <span className="shrink-0 text-xs text-ink-muted group-hover:text-ink max-sm:hidden">Ver mais ideias</span>
    </button>
  );
}
