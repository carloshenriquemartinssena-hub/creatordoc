import { useEffect, useState } from "react";
import { Check, ChevronDown, ChevronRight, ClipboardPaste, Copy, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { inputClass } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { aiErrorMessage } from "@/services/ai/client";
import { promptForApp, type AiTask } from "@/services/ai/tasks";
import { openExternal } from "@/services/native";
import { PartsList, summarizeParts } from "./AiAction";

/** The AI apps people already use. Each link opens the app when it is installed on the phone. */
export const AI_APPS = [
  { id: "chatgpt", name: "ChatGPT", url: "https://chatgpt.com/" },
  { id: "gemini", name: "Gemini", url: "https://gemini.google.com/app" },
  { id: "claude", name: "Claude", url: "https://claude.ai/new" },
  { id: "copilot", name: "Copilot", url: "https://copilot.microsoft.com/" },
] as const;

const LAST = "imunixx.ai.app";

/**
 * "Usar o app da sua IA": the easiest way to bring any AI in, on the phone or
 * the computer, with no key and no connection. The person copies the request,
 * pastes it into the AI app they already use and pastes the answer back. The
 * IMUNIXX sends nothing itself; the answer is read by the task's own parser.
 */
export function AppBridge<T>({ open, onClose, task, onResult }: { open: boolean; onClose: () => void; task: AiTask<T> | undefined; onResult: (result: T, model: string, providerName: string) => Promise<void> | void }) {
  const [copied, setCopied] = useState(false);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [app, setApp] = useState<string>(() => (typeof localStorage !== "undefined" && localStorage.getItem(LAST)) || "chatgpt");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setCopied(false);
      setAnswer("");
      setError(null);
    }
  }, [open]);

  const appName = AI_APPS.find((a) => a.id === app)?.name ?? "a sua IA";

  async function copy() {
    if (!task) return;
    try {
      await navigator.clipboard.writeText(promptForApp(task as AiTask<unknown>));
      setCopied(true);
    } catch {
      toast.error("Não consegui copiar. Toque e segure no texto em \"ver o pedido\" para copiar à mão.");
      setShowAll(true);
    }
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) setAnswer(text);
    } catch {
      toast.error("Toque e segure na caixa abaixo e escolha Colar.");
    }
  }

  async function use() {
    if (!task) return;
    setBusy(true);
    setError(null);
    try {
      const parsed = task.parse(answer, `app ${appName}`);
      await onResult(parsed, `app ${appName}`, appName);
      onClose();
    } catch (e) {
      setError(`${aiErrorMessage(e).replace(" ou escolha outro modelo", "")} Peça à IA: "responda só com o JSON" e cole de novo.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Usar o app da sua IA"
      description="Sem chave e sem conta nova: você leva o pedido para a IA que já usa e traz a resposta de volta."
      width={600}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={!answer.trim() || busy} onClick={() => void use()}>
            {busy ? "Lendo…" : "Usar a resposta"}
          </Button>
        </>
      }
    >
      <ol className="space-y-5 text-sm">
        <li>
          <p className="mb-2 font-semibold">
            <Step n={1} done={copied} /> Copie o pedido
          </p>
          <Button variant={copied ? "secondary" : "primary"} icon={copied ? <Check size={14} /> : <Copy size={14} />} disabled={!task} onClick={() => void copy()} data-autofocus>
            {copied ? "Copiado" : "Copiar o pedido"}
          </Button>
          {task && (
            <p className="mt-2 text-xs text-ink-faint">
              Vai no pedido: {summarizeParts(task.parts)}.
              <button type="button" onClick={() => setShowAll((v) => !v)} className="ml-1.5 inline-flex items-center text-ink-muted hover:text-ink">
                {showAll ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                ver o pedido
              </button>
            </p>
          )}
          {showAll && task && (
            <div className="mt-2">
              <PartsList parts={task.parts} />
            </div>
          )}
        </li>
        <li>
          <p className="mb-2 font-semibold">
            <Step n={2} done={false} /> Abra a sua IA, cole e envie
          </p>
          <div className="flex flex-wrap gap-2">
            {AI_APPS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  setApp(a.id);
                  try {
                    localStorage.setItem(LAST, a.id);
                  } catch {
                    // private mode: only the preference is lost
                  }
                  openExternal(a.url);
                }}
                className={cn(
                  "inline-flex h-[36px] items-center gap-1.5 rounded-ctl border px-3 text-sm",
                  app === a.id ? "border-tally/70 bg-tally-soft font-medium" : "border-line-strong text-ink-muted hover:text-ink",
                )}
              >
                {a.name} <ExternalLink size={12} aria-hidden />
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink-faint">Se o app estiver instalado no celular, ele abre direto. Vale qualquer outra IA que você use.</p>
        </li>
        <li>
          <div className="mb-2 flex items-center gap-2">
            <p className="font-semibold">
              <Step n={3} done={false} /> Copie a resposta e cole aqui
            </p>
            <Button size="sm" variant="ghost" className="ml-auto" icon={<ClipboardPaste size={13} />} onClick={() => void paste()}>
              Colar
            </Button>
          </div>
          <textarea
            aria-label="Resposta da IA"
            value={answer}
            rows={6}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder={`A resposta do ${appName}, inteira (começa com { ).`}
            className={cn(inputClass, "h-auto py-2 font-mono text-[12.5px] leading-relaxed")}
          />
          {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
        </li>
      </ol>
    </Dialog>
  );
}

function Step({ n, done }: { n: number; done: boolean }) {
  return (
    <span className={cn("mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold tabular", done ? "bg-ok text-canvas" : "bg-tally text-tally-ink")}>
      {done ? <Check size={11} /> : n}
    </span>
  );
}
