import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, MessageSquareShare, Sparkles } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { navigate } from "@/app/router";
import { useApp } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { ai, aiErrorMessage, aiSupported } from "@/services/ai/client";
import { PROVIDER_INFO, type AiProvider } from "@/services/ai/providers";
import { outgoingSize, request, type AiTask, type OutgoingPart } from "@/services/ai/tasks";
import { openExternal } from "@/services/native";
import { saveSetting } from "@/services/repos/settings";
import { AppBridge } from "./AppBridge";

const chars = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "caractere" : "caracteres"}`;

/** "Título, Roteiro (1.234 caracteres), Perfil (nicho, público)". */
export function summarizeParts(parts: OutgoingPart[]): string {
  const content = parts.filter((p) => !p.label.startsWith("Perfil:") && !p.label.startsWith("Persona:") && p.label !== "Plataforma");
  const profile = parts.filter((p) => p.label.startsWith("Perfil:")).map((p) => p.label.slice(8).toLowerCase());
  const personas = parts.filter((p) => p.label.startsWith("Persona:")).length;
  const out = content.map((p) => (p.text.length > 200 ? `${p.label.toLowerCase()} (${chars(p.text.length)})` : p.label.toLowerCase()));
  if (personas) out.push(personas === 1 ? "1 persona" : `${personas} personas`);
  if (profile.length) out.push(`perfil (${profile.join(", ")})`);
  return out.join(", ");
}

export function PartsList({ parts }: { parts: OutgoingPart[] }) {
  return (
    <dl className="max-h-[40vh] space-y-2 overflow-y-auto rounded-ctl border border-line bg-canvas p-3 text-xs">
      {parts.map((p, i) => (
        <div key={i}>
          <dt className="text-ink-faint">{p.label}</dt>
          <dd className="mt-0.5 whitespace-pre-wrap break-words text-ink-muted">{p.text}</dd>
        </div>
      ))}
    </dl>
  );
}

interface Props<T> {
  /** Changes whenever what would be sent changes. */
  taskKey: readonly unknown[];
  build: () => Promise<AiTask<T>>;
  label: string;
  onResult: (result: T, model: string, providerName: string) => Promise<void> | void;
  disabled?: ReactNode;
}

/**
 * One AI action: says where the content goes and exactly what goes, asks
 * for consent the first time per provider, then sends on click. Nothing is
 * sent without the click (docs/adr/0009, spec §15).
 */
export function AiAction<T>({ taskKey, build, label, onResult, disabled }: Props<T>) {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const active = settings["ai.active"];
  // The task is built on the device (no network): needed both to send and to copy into an AI app.
  const task = useQuery({ queryKey: [...qk.ai, "task", ...taskKey], queryFn: build, enabled: !disabled, staleTime: 0 });
  const [showAll, setShowAll] = useState(false);
  const [consent, setConsent] = useState(false);
  const [running, setRunning] = useState(false);
  const [bridge, setBridge] = useState(false);

  if (disabled) return <p className="text-xs text-ink-faint">{disabled}</p>;
  const bridgeDialog = <AppBridge open={bridge} onClose={() => setBridge(false)} task={task.data} onResult={onResult} />;
  if (!active || !aiSupported()) {
    return (
      <div className="text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button size="sm" icon={<MessageSquareShare size={13} />} disabled={!task.data} onClick={() => setBridge(true)}>
            {label} no app da sua IA
          </Button>
          <span className="text-ink-faint">
            ChatGPT, Gemini, Claude ou Copilot, sem chave.
            {aiSupported() && (
              <>
                {" "}
                Ou{" "}
                <button type="button" className="text-ink-muted underline-offset-2 hover:text-ink hover:underline" onClick={() => navigate({ module: "settings", item: "ai" })}>
                  conecte uma IA
                </button>{" "}
                para fazer direto.
              </>
            )}
          </span>
          {task.isError && <span className="text-danger">{aiErrorMessage(task.error)}</span>}
        </div>
        {bridgeDialog}
      </div>
    );
  }

  const info = PROVIDER_INFO[active.provider];
  const consented = !!settings["ai.consents"][active.provider];

  async function send() {
    if (!task.data || !active) return;
    setRunning(true);
    try {
      const res = await ai().complete(request(task.data as AiTask<unknown>, active.provider, active.model));
      const parsed = task.data.parse(res.text, res.model);
      await onResult(parsed, res.model, info.name);
    } catch (e) {
      toast.error(aiErrorMessage(e));
    } finally {
      setRunning(false);
    }
  }

  async function agreeAndSend() {
    if (!active) return;
    await saveSetting(session, "ai.consents", { ...settings["ai.consents"], [active.provider]: session.now() });
    await invalidate("settings");
    setConsent(false);
    await send();
  }

  return (
    <div className="text-xs">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button size="sm" icon={<Sparkles size={13} />} disabled={!task.data || running} onClick={() => (consented ? void send() : setConsent(true))}>
          {running ? "Gerando…" : label}
        </Button>
        {task.data && (
          <span className="text-ink-faint">
            vai enviar para {info.name} · {active.model}: {summarizeParts(task.data.parts)}
            <button type="button" onClick={() => setShowAll((v) => !v)} className="ml-1.5 inline-flex items-center text-ink-muted hover:text-ink">
              {showAll ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              ver tudo
            </button>
          </span>
        )}
        {task.isError && <span className="text-danger">{aiErrorMessage(task.error)}</span>}
        <button type="button" className="text-ink-faint underline-offset-2 hover:text-ink hover:underline" onClick={() => setBridge(true)}>
          ou usar o app da sua IA
        </button>
      </div>
      {bridgeDialog}
      {showAll && task.data && (
        <div className="mt-2">
          <PartsList parts={task.data.parts} />
          <p className="mt-1 text-ink-faint">Mais as instruções da tarefa · {chars(outgoingSize(task.data as AiTask<unknown>))} no total.</p>
        </div>
      )}
      <AiConsentDialog
        open={consent}
        provider={active.provider}
        parts={task.data?.parts ?? null}
        onClose={() => setConsent(false)}
        onAgree={() => void agreeAndSend()}
      />
    </div>
  );
}

/**
 * First send to a provider: where it goes, what it costs, when, and exactly
 * what goes this time. Shared by every AI action and the Assistant.
 */
export function AiConsentDialog({
  open,
  provider,
  parts,
  summary,
  onClose,
  onAgree,
}: {
  open: boolean;
  provider: AiProvider;
  parts: OutgoingPart[] | null;
  summary?: string;
  onClose: () => void;
  onAgree: () => void;
}) {
  const info = PROVIDER_INFO[provider];
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Enviar para ${info.name}?`}
      description="É a primeira vez que o IMUNIXX envia conteúdo para este provedor. Confira o que sai do seu computador."
      width={580}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" data-autofocus onClick={onAgree}>
            Concordo, enviar
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm">
        <ul className="space-y-1 text-ink-muted">
          <li>
            <span className="text-ink">Para onde vai:</span> {info.destination}.
          </li>
          <li>
            <span className="text-ink">Custo:</span> {info.cost}
          </li>
          <li>
            <span className="text-ink">Quando:</span> só quando você tocar em um botão como este. Nada roda em segundo plano.
          </li>
          <li>
            <span className="text-ink">Guardado:</span> a resposta fica no IMUNIXX; o que o provedor faz com o pedido segue a{" "}
            <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={() => openExternal(info.privacyUrl)}>
              política dele
            </button>
            .
          </li>
        </ul>
        {parts && (
          <>
            <p className="text-xs text-ink-muted">Desta vez vai: {summary ?? summarizeParts(parts)}.</p>
            {parts.length > 0 && <PartsList parts={parts} />}
          </>
        )}
        <p className={cn("text-xs text-ink-faint")}>
          Depois desta vez, cada botão de IA mostra uma linha com o que vai ser enviado. Você pode retirar este consentimento em Configurações → Conexões de IA.
        </p>
      </div>
    </Dialog>
  );
}
