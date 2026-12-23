import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Send, Trophy } from "lucide-react";
import { useInvalidate } from "@/app/queries";
import { useApp } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { errorMessage, toast } from "@/components/ui/Toast";
import { zonedDate } from "@/lib/zoned";
import { applicationMonth, applyAvailable, buildApplication, monthLabel, SCORE_RULES, sendApplication } from "@/services/community";
import type { CreatorProfile } from "@/services/repos/profile";
import { monthRecap } from "@/services/repos/recap";
import { saveSetting } from "@/services/repos/settings";

/** "Enviar minha candidatura": a summary of the past month, sent to the community's Discord after the person sees it. */
export function ApplyCard({ profile, ready }: { profile: CreatorProfile; ready: boolean }) {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const today = zonedDate(session.now(), session.tz());
  const month = applicationMonth(today);
  const available = useQuery({ queryKey: ["community-apply-available"], queryFn: applyAvailable, staleTime: Infinity });
  const recap = useQuery({ queryKey: ["recap", month], queryFn: () => monthRecap(session, month!), enabled: !!month });
  const [sending, setSending] = useState(false);
  const applied = settings["community.applied"];
  const done = !!month && applied?.month === month;
  const app = recap.data ? buildApplication(recap.data, profile, session.deviceId) : null;
  const canSend = !!app && ready && available.data && !done && app.activeDays > 0;

  async function send() {
    if (!app) return;
    setSending(true);
    try {
      await sendApplication(app, profile.avatar);
      await saveSetting(session, "community.applied", { month: app.month, at: session.now() });
      await invalidate("settings");
      toast.ok("Candidatura enviada! Boa sorte 🍀");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSending(false);
    }
  }

  const nextOpen = (() => {
    const [y, m] = today.slice(0, 7).split("-").map(Number);
    return monthLabel(m === 12 ? `${y! + 1}-01` : `${y}-${String(m! + 1).padStart(2, "0")}`).toLowerCase();
  })();

  return (
    <section className="today-card rounded-[22px] border border-line p-6 max-md:p-5">
      <div className="flex items-center gap-2 text-[13px] font-medium text-tally">
        <Trophy size={15} /> Candidatura aos destaques
      </div>
      {!month ? (
        <p className="mt-2 text-[14.5px] text-ink-muted">
          As candidaturas do mês abrem do dia 1º ao dia 10 do mês seguinte. A próxima janela é em <b className="text-ink">{nextOpen}</b>: o app vai
          montar o resumo do seu mês para você enviar com um toque.
        </p>
      ) : (
        <>
          <h3 className="condensed mt-1 text-[22px] font-semibold">Concorra aos destaques de {monthLabel(month).toLowerCase()}</h3>
          {app && (
            <div className="mt-3 grid grid-cols-3 gap-2 max-md:grid-cols-2">
              {[
                ["Pontos", app.score],
                ["Publicações", app.published],
                ["Dias criando", app.activeDays],
                ["Maior sequência", app.bestStreak],
                ["Horas", String(app.hours).replace(".", ",")],
                ["Revisões", app.preflightRuns],
              ].map(([l, v]) => (
                <div key={l} className="rounded-[14px] bg-hover px-3 py-2.5">
                  <div className="condensed text-[22px] font-semibold">{v}</div>
                  <div className="text-[12px] text-ink-muted">{l}</div>
                </div>
              ))}
            </div>
          )}
          <details className="mt-3 text-[13px] text-ink-muted">
            <summary className="cursor-pointer">Como os pontos são contados e o que é enviado</summary>
            <ul className="mt-2 list-disc space-y-0.5 pl-5">
              {SCORE_RULES.map((r) => (
                <li key={r.key}>
                  {r.points} {r.points === 1 ? "ponto" : "pontos"} por {r.label}
                </li>
              ))}
            </ul>
            <p className="mt-2">
              Vai para o canal da comunidade no Discord: seu nome, seu @, seu nicho, {profile.avatar ? "sua foto, " : ""}os números acima e um código curto
              deste aparelho (para evitar candidaturas repetidas). Nenhuma ideia, roteiro ou conteúdo seu sai do aparelho. A equipe escolhe os destaques
              e publica no app para todos.
            </p>
          </details>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button variant="primary" onClick={() => void send()} disabled={!canSend || sending}>
              <Send size={14} /> {done ? "Candidatura enviada" : sending ? "Enviando…" : "Enviar minha candidatura"}
            </Button>
            <span className="text-xs text-ink-faint">
              {done
                ? "Você já se candidatou este mês. O resultado aparece aqui quando for publicado."
                : !available.data
                  ? "O envio abre em breve, quando o canal da comunidade estiver pronto."
                  : !ready
                    ? "Preencha o seu nome e o seu @ no perfil para enviar."
                    : app && app.activeDays === 0
                      ? "Nenhuma atividade registrada nesse mês."
                      : "Um toque e o resumo vai para a equipe."}
            </span>
          </div>
        </>
      )}
    </section>
  );
}
