import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { qk, useInvalidate } from "@/app/queries";
import { useApp } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/time";
import { ai, aiErrorMessage, aiSupported, type AiModel } from "@/services/ai/client";
import { AI_PROVIDERS, PROVIDER_INFO, SUBSCRIPTION_NOTE, type AiProvider } from "@/services/ai/providers";
import { isAndroidApp, openExternal } from "@/services/native";
import { saveSetting } from "@/services/repos/settings";

function useAiStatus() {
  const status = useQuery({ queryKey: [...qk.ai, "status"], queryFn: () => ai().status(), staleTime: 0 });
  const ollama = useQuery({ queryKey: [...qk.ai, "ollama"], queryFn: () => ai().ollama(), staleTime: 0 });
  const usable = (p: AiProvider) => (p === "ollama" ? !!ollama.data?.running : !!status.data?.connected[p]);
  return { status, ollama, usable };
}

function Link({ href, children }: { href: string; children: string }) {
  return (
    <button type="button" onClick={() => openExternal(href)} className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink">
      {children} <ExternalLink size={11} />
    </button>
  );
}

function ProviderRow({ p, state }: { p: AiProvider; state: ReturnType<typeof useAiStatus> }) {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const info = PROVIDER_INFO[p];
  const [keyDraft, setKeyDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const connected = state.usable(p);
  const supported = aiSupported();

  async function act(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    try {
      await fn();
      await invalidate("ai");
      if (ok) toast.ok(ok);
      return true;
    } catch (e) {
      toast.error(aiErrorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!(await act(() => ai().removeKey(p), `${info.name} desconectado`))) return;
    if (settings["ai.active"]?.provider === p) {
      await saveSetting(session, "ai.active", null);
      await invalidate("settings");
    }
  }

  let stateText: string;
  if (p === "ollama") {
    stateText = state.ollama.data?.running
      ? `Encontrado neste computador · ${fmt.count(state.ollama.data.models.length, "modelo", "modelos")}`
      : "Não encontrado neste computador";
  } else stateText = connected ? "Conectado" : "Não conectado";

  return (
    <li className="border-t border-line py-4 first:border-0">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-medium">{info.name}</span>
            <span className={cn("text-xs", connected ? "text-tally" : "text-ink-faint")}>{stateText}</span>
          </div>
          <p className="mt-0.5 max-w-[62ch] text-xs leading-relaxed text-ink-muted">{info.cost}</p>
          <div className="mt-1 flex gap-3">
            {info.keyUrl && <Link href={info.keyUrl}>Criar chave</Link>}
            {p === "ollama" && <Link href="https://ollama.com/download">Baixar o Ollama</Link>}
            <Link href={info.privacyUrl}>{p === "ollama" ? "Site" : "Privacidade"}</Link>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {p === "openrouter" &&
            (connected ? (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void disconnect()}>
                Desconectar
              </Button>
            ) : busy ? (
              <>
                <span className="text-xs text-ink-muted">Aguardando o navegador…</span>
                <Button size="sm" variant="ghost" onClick={() => void ai().cancelConnect()}>
                  Cancelar
                </Button>
              </>
            ) : (
              <Button size="sm" variant="primary" disabled={!supported} onClick={() => void act(() => ai().connectOpenRouter(), "OpenRouter conectado")}>
                Conectar
              </Button>
            ))}
          {p === "ollama" && (
            <Button size="sm" variant="ghost" disabled={!supported || state.ollama.isFetching} onClick={() => void state.ollama.refetch()}>
              Procurar de novo
            </Button>
          )}
          {info.connect === "key" &&
            (connected ? (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void disconnect()}>
                Remover chave
              </Button>
            ) : (
              keyDraft === null && (
                <Button size="sm" disabled={!supported} onClick={() => setKeyDraft("")}>
                  Usar minha chave
                </Button>
              )
            ))}
        </div>
      </div>
      {keyDraft !== null && !connected && (
        <form
          className="mt-3 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void act(() => ai().saveKey(p, keyDraft), isAndroidApp ? "Chave guardada no cofre do celular" : "Chave guardada no cofre do Windows").then((ok) => ok && setKeyDraft(null));
          }}
        >
          <Input
            type="password"
            autoComplete="off"
            spellCheck={false}
            data-autofocus
            aria-label={`Chave de API ${info.name}`}
            placeholder={info.keyHint}
            value={keyDraft}
            onChange={(e) => setKeyDraft(e.target.value)}
            className="max-w-[360px]"
          />
          <Button size="sm" type="submit" variant="primary" disabled={busy || !keyDraft.trim()}>
            Guardar
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setKeyDraft(null)}>
            Cancelar
          </Button>
        </form>
      )}
    </li>
  );
}

function ActivePicker({ state }: { state: ReturnType<typeof useAiStatus> }) {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const active = settings["ai.active"];
  const usable = AI_PROVIDERS.filter((p) => state.usable(p));
  const [provider, setProvider] = useState<AiProvider | null>(active?.provider ?? null);
  const [model, setModel] = useState(active?.model ?? "");
  const current = provider && usable.includes(provider) ? provider : null;
  const models = useQuery({
    queryKey: [...qk.ai, "models", current],
    queryFn: (): Promise<AiModel[]> => (current === "ollama" ? Promise.resolve(state.ollama.data?.models ?? []) : ai().models(current!)),
    enabled: !!current,
    staleTime: 10 * 60_000,
  });

  if (!usable.length) {
    return <p className="text-sm text-ink-muted">Conecte um provedor abaixo para escolher qual IA as análises usam.</p>;
  }
  const options = models.data ?? [];
  const suggestions = current
    ? [...options.filter((m) => m.free), ...options.filter((m) => !m.free)].slice(0, 400)
    : [];

  async function save() {
    if (!current || !model.trim()) return;
    await saveSetting(session, "ai.active", { provider: current, model: model.trim() });
    await invalidate("settings");
    toast.ok("IA escolhida");
  }

  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label="Provedor usado nas análises" className="flex flex-wrap gap-1">
        {usable.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={current === p}
            onClick={() => {
              setProvider(p);
              setModel(active?.provider === p ? active.model : PROVIDER_INFO[p].suggestedModels[0] ?? "");
            }}
            className={cn("h-[26px] rounded-[4px] border px-2 text-xs", current === p ? "border-tally/60 text-ink" : "border-line text-ink-muted hover:text-ink")}
          >
            {PROVIDER_INFO[p].name}
          </button>
        ))}
      </div>
      {current && (
        <div className="flex items-center gap-2">
          <Input list="ai-models" aria-label="Modelo" value={model} onChange={(e) => setModel(e.target.value)} className="max-w-[360px]" placeholder="Modelo" />
          <datalist id="ai-models">
            {(suggestions.length ? suggestions : PROVIDER_INFO[current].suggestedModels.map((id) => ({ id, name: id, free: false }))).map((m) => (
              <option key={m.id} value={m.id}>
                {m.free ? `${m.name} · gratuito` : m.name}
              </option>
            ))}
          </datalist>
          <Button size="sm" variant="primary" disabled={!model.trim() || (active?.provider === current && active.model === model.trim())} onClick={() => void save()}>
            Usar este
          </Button>
        </div>
      )}
      {current === "openrouter" && options.some((m) => m.free) && (
        <p className="text-xs text-ink-faint">Modelos marcados como gratuitos não usam créditos, mas têm limite diário no OpenRouter.</p>
      )}
      {models.isError && <p className="text-xs text-danger">{aiErrorMessage(models.error)}</p>}
      {active && (
        <p className="text-xs text-ink-muted">
          Em uso: {PROVIDER_INFO[active.provider].name} · {active.model}
        </p>
      )}
    </div>
  );
}

function Consents() {
  const { session, settings } = useApp();
  const invalidate = useInvalidate();
  const entries = Object.entries(settings["ai.consents"]) as [AiProvider, number][];
  if (!entries.length) return null;
  return (
    <div>
      <h3 className="text-sm font-medium">Consentimentos</h3>
      <ul className="mt-1 space-y-1">
        {entries.map(([p, at]) => (
          <li key={p} className="flex items-center gap-3 text-xs text-ink-muted">
            <span>
              {PROVIDER_INFO[p].name}: concordou em {fmt.date(at)}
            </span>
            <button
              type="button"
              className="text-ink-faint underline-offset-2 hover:text-ink hover:underline"
              onClick={() => {
                const next = { ...settings["ai.consents"] };
                delete next[p];
                void saveSetting(session, "ai.consents", next).then(() => invalidate("settings"));
              }}
            >
              Retirar
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Settings → Conexões de IA. Optional: everything else works without it. */
export function AiSection() {
  const state = useAiStatus();
  return (
    <div className="space-y-6">
      <div className="rounded-[16px] border border-tally/40 bg-tally-tint p-4">
        <p className="text-sm font-semibold">Sem chave: use o app da sua IA</p>
        <p className="mt-1 max-w-[62ch] text-xs leading-relaxed text-ink-muted">
          Em cada botão de IA do IMUNIXX há a opção "no app da sua IA": o app copia o pedido, você cola no ChatGPT, Gemini, Claude ou Copilot que já usa e traz a resposta
          de volta. Funciona no celular e no computador, com o plano gratuito delas, sem conectar nada aqui.
        </p>
        {!aiSupported() && <p className="mt-2 text-xs text-ink-faint">Nesta pré-visualização no navegador, só esse caminho funciona. A conexão direta funciona no aplicativo.</p>}
      </div>
      {state.status.data?.vaultError && <p className="text-sm text-danger">{state.status.data.vaultError}</p>}
      <div>
        <h3 className="mb-2 text-sm font-medium">IA usada nas análises</h3>
        <ActivePicker state={state} />
      </div>
      <div>
        <h3 className="text-sm font-medium">Provedores</h3>
        <p className="mt-1 max-w-[62ch] text-xs leading-relaxed text-ink-faint">
          {isAndroidApp ? "As chaves ficam no cofre do Android (Keystore), nunca no banco do IMUNIXX nem nos backups." : "As chaves ficam no cofre do Windows (Gerenciador de Credenciais), nunca no banco do IMUNIXX nem nos backups."} {SUBSCRIPTION_NOTE}
        </p>
        <ul className="mt-2">
          {AI_PROVIDERS.filter((p) => !(isAndroidApp && p === "ollama")).map((p) => (
            <ProviderRow key={p} p={p} state={state} />
          ))}
        </ul>
      </div>
      <Consents />
    </div>
  );
}
