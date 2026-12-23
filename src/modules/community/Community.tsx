import { useQuery } from "@tanstack/react-query";
import { Crown, Flame, Medal, Sparkles, Star, UsersRound } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { PlatformMark } from "@/components/ui/Glyph";
import { errorMessage, toast } from "@/components/ui/Toast";
import { PageHeader } from "@/layouts/PageHeader";
import { cn } from "@/lib/cn";
import { currentEdition, monthLabel, PROFILE_URL, type HighlightedCreator } from "@/services/community";
import { openExternal } from "@/services/native";
import { PLATFORMS } from "@/services/repos/content";
import { getProfile } from "@/services/repos/profile";
import { saveSetting } from "@/services/repos/settings";

function Handles({ handles }: { handles: HighlightedCreator["handles"] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {PLATFORMS.filter((p) => handles[p]).map((p) => (
        <button
          key={p}
          type="button"
          onClick={() => openExternal(PROFILE_URL[p](handles[p]!))}
          className="inline-flex items-center gap-1.5 rounded-full bg-black/25 px-2.5 py-1 text-[12.5px] hover:bg-black/40"
        >
          <PlatformMark platform={p} /> @{handles[p]}
        </button>
      ))}
    </div>
  );
}

/** The big banner of one highlighted creator. */
function Banner({ c, rank, preview }: { c: HighlightedCreator; rank?: number; preview?: boolean }) {
  return (
    <div className="today-card relative overflow-hidden rounded-[22px] border border-tally/40 p-6 text-white max-md:p-5" style={{ background: "radial-gradient(120% 140% at 0% 0%, #f5b83d 0%, #9c5a12 38%, #221a10 78%)" }}>
      <svg viewBox="0 0 400 200" className="pointer-events-none absolute inset-0 size-full opacity-30" preserveAspectRatio="xMidYMid slice" aria-hidden>
        {[0, 1, 2, 3, 4, 5].map((i) => <circle key={i} cx="360" cy="30" r={30 + i * 34} fill="none" stroke="#fff" strokeOpacity="0.35" />)}
      </svg>
      <div className="relative flex flex-wrap items-center gap-5">
        <div className="relative">
          <Avatar src={c.photo} name={c.name} size={104} className="ring-4 ring-white/80" />
          <span className="absolute -right-1 -bottom-1 grid size-9 place-items-center rounded-full bg-white text-[#9c5a12] shadow-float">
            {rank === 1 || preview ? <Crown size={18} /> : <Medal size={18} />}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-medium text-white/80">{preview ? "Prévia com o seu perfil" : `Destaque do mês${rank ? ` · #${rank}` : ""}`}</div>
          <div className="condensed mt-0.5 text-[30px] leading-tight font-semibold tracking-[-0.02em] max-md:text-[24px]">{c.name || "Seu nome aqui"}</div>
          {c.niche && <div className="text-sm text-white/85">{c.niche}</div>}
          <p className="mt-2 max-w-[520px] text-[13.5px] text-white/90">{c.reason}</p>
          <div className="mt-3">
            <Handles handles={c.handles} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function Community() {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const profile = useQuery({ queryKey: qk.profile, queryFn: () => getProfile(session) });
  const edition = currentEdition();
  const p = profile.data;
  const optIn = settings["community.optIn"];
  const ready = !!p && !!p.avatar && !!p.displayName && Object.keys(p.handles).length > 0;
  const missing = p ? [!p.avatar && "foto", !p.displayName && "nome", Object.keys(p.handles).length === 0 && "@ de uma rede"].filter(Boolean) : [];

  async function setOptIn(v: boolean) {
    try {
      await saveSetting(session, "community.optIn", v);
      await invalidate("settings");
      if (v) toast.ok("Anotado! Quando a Comunidade abrir, você poderá concorrer aos destaques.");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Comunidade" meta={edition ? monthLabel(edition.month) : "Em breve"} />
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[920px] space-y-6 px-8 py-8 max-md:px-4 max-md:py-5">
          {edition ? (
            <>
              <h2 className="condensed text-[26px] font-semibold tracking-[-0.02em]">Destaques de {monthLabel(edition.month).toLowerCase()}</h2>
              {edition.creators.map((c, i) => (
                <Banner key={c.name} c={c} rank={i + 1} />
              ))}
            </>
          ) : (
            <section className="today-card rounded-[22px] bg-raised p-7 max-md:p-5">
              <div className="flex items-center gap-2 text-[13px] font-medium text-tally">
                <Sparkles size={15} /> Novo lançamento em breve
              </div>
              <h2 className="condensed mt-2 text-[34px] leading-[1.08] font-semibold tracking-[-0.025em] max-md:text-[26px]">
                Os criadores mais dedicados do mês, em destaque para todo mundo ver.
              </h2>
              <p className="mt-3 max-w-[640px] text-[14.5px] text-ink-muted">
                Todo mês, uma atualização do IMUNIXX vai trazer um banner grande com os criadores que mais se empenharam no mês anterior: foto, nome,
                nicho e o @ de cada rede, para a comunidade conhecer e seguir. O destaque fica no ar o mês inteiro, até a próxima turma.
              </p>
              <ul className="mt-5 grid gap-3 md:grid-cols-3">
                {[
                  { icon: Flame, t: "Constância", d: "Quem manteve a sequência e bateu a meta da semana." },
                  { icon: Star, t: "Capricho", d: "Quem revisou os vídeos no Preflight antes de postar." },
                  { icon: UsersRound, t: "Comunidade", d: "Quem ajudou, fez collabs e deu feedback sobre o app." },
                ].map(({ icon: I, t, d }) => (
                  <li key={t} className="rounded-[16px] border border-line p-4">
                    <I size={18} className="text-tally" />
                    <div className="mt-2 text-sm font-semibold">{t}</div>
                    <div className="mt-0.5 text-[13px] text-ink-muted">{d}</div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h3 className="condensed text-[20px] font-semibold">Como o seu destaque vai aparecer</h3>
            <p className="mt-1 text-[13.5px] text-ink-muted">Uma prévia montada com o seu perfil. Nada sai do seu aparelho.</p>
            <div className="mt-4">
              {p && (
                <Banner
                  preview
                  c={{
                    name: p.displayName,
                    photo: p.avatar,
                    handles: p.handles,
                    niche: p.mainNiche,
                    reason: "Aqui vai o motivo do destaque, como “manteve 30 dias de sequência e revisou todos os vídeos antes de postar”.",
                  }}
                />
              )}
            </div>
            <div className={cn("mt-4 flex flex-wrap items-center gap-3 rounded-[16px] border p-4", ready ? "border-ok/40" : "border-line")}>
              <div className="min-w-0 flex-1 text-sm">
                {ready ? (
                  <span>Seu perfil está pronto para a Comunidade.</span>
                ) : (
                  <span>
                    Falta: <span className="font-medium">{missing.join(", ")}</span>.
                  </span>
                )}
              </div>
              <Button variant={ready ? "secondary" : "primary"} onClick={() => navigate({ module: "settings", item: "profile" })}>
                {ready ? "Editar o meu perfil" : "Preparar o meu perfil"}
              </Button>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={optIn} onChange={(e) => void setOptIn(e.target.checked)} className="size-4 accent-[var(--color-tally)]" />
                Quero concorrer aos destaques
              </label>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
