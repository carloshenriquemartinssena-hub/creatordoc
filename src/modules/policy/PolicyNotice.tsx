import { useState } from "react";
import { useInvalidate } from "@/app/queries";
import { useApp } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { errorMessage, toast } from "@/components/ui/Toast";
import { fmt } from "@/lib/time";
import { saveSetting } from "@/services/repos/settings";
import { POLICY_SECTIONS, POLICY_SHORT, POLICY_SUMMARY, POLICY_VERSION, policyAccepted } from "./policy";

export function PolicyText() {
  return (
    <div className="space-y-4">
      {POLICY_SECTIONS.map((s) => (
        <section key={s.title}>
          <h3 className="text-sm font-semibold">{s.title}</h3>
          <ul className="mt-1.5 space-y-1.5">
            {s.items.map((t) => (
              <li key={t} className="flex gap-2 text-sm leading-relaxed text-ink-muted">
                <span className="mt-[9px] size-1 shrink-0 rounded-full bg-ink-faint" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function useAccept() {
  const { session } = useApp();
  const invalidate = useInvalidate();
  return async () => {
    try {
      await saveSetting(session, "policy.accepted", { version: POLICY_VERSION, at: session.now() });
      await invalidate("settings");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
}

/**
 * Shown once per version of the notice. Closing without accepting hides it for
 * this session only; it comes back on the next start, never in a loop.
 */
export function PolicyNotice() {
  const { settings } = useApp();
  const [dismissed, setDismissed] = useState(false);
  const [full, setFull] = useState(false);
  const accept = useAccept();
  const open = !dismissed && !policyAccepted(settings["policy.accepted"]);
  return (
    <Dialog
      open={open}
      onClose={() => setDismissed(true)}
      title="Antes de começar"
      width={560}
      footer={
        <>
          <Button variant="ghost" onClick={() => setDismissed(true)}>
            Ler depois
          </Button>
          <Button variant="primary" data-autofocus onClick={() => void accept()}>
            Entendi e concordo
          </Button>
        </>
      }
    >
      <ul className="space-y-2 text-sm leading-relaxed text-ink-muted">
        {POLICY_SHORT.map((t) => (
          <li key={t} className="flex gap-2">
            <span className="mt-[9px] size-1 shrink-0 rounded-full bg-tally" aria-hidden />
            {t}
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => setFull(!full)} aria-expanded={full} className="mt-4 text-xs text-ink-muted underline underline-offset-2 hover:text-ink">
        {full ? "Esconder o aviso completo" : "Ler o aviso completo"}
      </button>
      {full && (
        <div className="mt-4 border-t border-line pt-4">
          <p className="mb-4 text-sm text-ink-muted">{POLICY_SUMMARY}</p>
          <PolicyText />
        </div>
      )}
      <p className="mt-5 text-xs text-ink-faint">Você pode reler este aviso a qualquer momento em Configurações → Avançado → Avisos e uso.</p>
    </Dialog>
  );
}

export function PolicySection() {
  const { settings } = useApp();
  const accept = useAccept();
  const value = settings["policy.accepted"];
  const ok = policyAccepted(value);
  return (
    <div>
      <PolicyText />
      <div className="mt-6 flex items-center gap-3 text-sm">
        {ok ? (
          <span className="text-ink-muted">
            Você aceitou a versão <span className="tabular">{POLICY_VERSION}</span> em {fmt.date(value!.at)}.
          </span>
        ) : (
          <>
            <Button variant="primary" onClick={() => void accept()}>
              Entendi e concordo
            </Button>
            <span className="text-ink-faint">Versão {POLICY_VERSION}</span>
          </>
        )}
      </div>
    </div>
  );
}
