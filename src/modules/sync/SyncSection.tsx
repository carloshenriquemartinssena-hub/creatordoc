import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { qk, useInvalidate } from "@/app/queries";
import { Button } from "@/components/ui/Button";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/time";
import { isAndroidApp, isDesktop } from "@/services/native";
import { sync, type SyncStatus } from "@/services/sync";

/** What goes to the user's Drive, said before they connect (no hidden traffic). */
export function WhatTravels() {
  return (
    <ul className="max-w-[62ch] list-disc space-y-1 pl-5 text-xs leading-relaxed text-ink-muted">
      <li>
        Vai para uma <strong className="font-medium text-ink">pasta oculta do IMUNIXX no seu Google Drive</strong>: ideias, conteúdos,
        calendário, tarefas, séries, etiquetas, perfil, metas, carrosséis, publicações e relatórios importados.
      </li>
      <li>
        Não vão: os arquivos de vídeo e imagem (só o nome e o caminho deles), os ajustes deste aparelho, a licença e as chaves de IA.
      </li>
      <li>O IMUNIXX só enxerga essa pasta. Ele não lê nem lista nenhum outro arquivo do seu Drive.</li>
      <li>Não passa por nenhum servidor do IMUNIXX: vai direto do aparelho para a sua conta Google.</li>
    </ul>
  );
}

function stateLine(s: SyncStatus): { text: string; tone: "ok" | "muted" | "warn" } {
  if (s.running) return { text: "Sincronizando…", tone: "muted" };
  if (s.error) return { text: s.error.message, tone: "warn" };
  if (s.pending > 0) return { text: `${fmt.count(s.pending, "alteração esperando", "alterações esperando")} para enviar`, tone: "muted" };
  if (s.lastOkAt) return { text: `Tudo sincronizado · ${fmt.relative(s.lastOkAt)}`, tone: "ok" };
  return { text: "Ainda não sincronizou", tone: "muted" };
}

export function SyncSection() {
  const invalidate = useInvalidate();
  const status = useQuery({ queryKey: qk.sync, queryFn: sync.status, staleTime: 0, refetchInterval: 15_000 });
  const [connecting, setConnecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const s = status.data;

  if (!isDesktop) {
    return <p className="text-sm text-ink-muted">A sincronização funciona no app instalado (Windows e Android), não na pré-visualização do navegador.</p>;
  }
  if (!s) return null;
  if (!s.available) {
    return (
      <p className="max-w-[62ch] text-sm text-ink-muted">
        Esta versão do IMUNIXX ainda não tem a sincronização pelo Google Drive ativada. Ela chega numa atualização, sem custo, como
        todas as outras.
      </p>
    );
  }

  async function connect() {
    setConnecting(true);
    try {
      const account = await sync.connect();
      toast.ok(`Conectado a ${account}. A primeira sincronização já começou.`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setConnecting(false);
      await invalidate("sync");
    }
  }

  async function act(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.ok(ok);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
      await invalidate("sync");
    }
  }

  if (!s.enabled) {
    return (
      <div className="space-y-4">
        <WhatTravels />
        <div className="flex items-center gap-2">
          {connecting ? (
            <>
              <span className="text-xs text-ink-muted">{isAndroidApp ? "Aguardando o Google…" : "Aguardando o navegador…"}</span>
              {!isAndroidApp && (
                <Button size="sm" variant="ghost" onClick={() => void sync.cancelConnect()}>
                  Cancelar
                </Button>
              )}
            </>
          ) : (
            <Button size="sm" variant="primary" onClick={() => void connect()}>
              Conectar com o Google
            </Button>
          )}
        </div>
        <p className="max-w-[62ch] text-xs text-ink-faint">
          Use a mesma conta Google no computador e no celular. A sincronização acontece com o app aberto: as alterações saem alguns
          segundos depois de feitas e as dos outros aparelhos chegam em até dois minutos.
        </p>
      </div>
    );
  }

  const line = stateLine(s);
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-4 max-md:flex-wrap max-md:gap-3">
        <div className="min-w-0 flex-1 max-md:basis-full">
          <div className="text-sm">
            Google Drive de <span className="font-medium">{s.account}</span>
          </div>
          <div className={cn("mt-0.5 text-xs", line.tone === "ok" ? "text-tally" : line.tone === "warn" ? "text-danger" : "text-ink-muted")}>
            {line.text}
          </div>
          {s.newerElsewhere && (
            <p className="mt-2 max-w-[62ch] text-xs text-danger">
              Outro aparelho usa uma versão mais nova do IMUNIXX. Atualize este aparelho para receber as alterações dele; as daqui
              continuam sendo enviadas.
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {s.error?.code === "auth" ? (
            <Button size="sm" variant="primary" disabled={connecting} onClick={() => void connect()}>
              {connecting ? "Aguardando…" : "Conectar de novo"}
            </Button>
          ) : (
            <Button size="sm" disabled={busy || s.running} onClick={() => void act(() => sync.now())}>
              Sincronizar agora
            </Button>
          )}
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(() => sync.disconnect(), "Sincronização desligada neste aparelho")}>
            Desconectar
          </Button>
        </div>
      </div>
      <div>
        <div className="text-xs font-medium text-ink-muted">Outros aparelhos nesta conta</div>
        {s.devices.length === 0 ? (
          <p className="mt-1 text-xs text-ink-faint">Nenhum ainda. Instale o IMUNIXX no outro aparelho e conecte a mesma conta Google.</p>
        ) : (
          <ul className="mt-1">
            {s.devices.map((d) => (
              <li key={d.id} className="flex items-baseline gap-3 border-t border-line py-2 text-sm first:border-0">
                <span className="min-w-0 flex-1 truncate">{d.name}</span>
                <span className="text-xs text-ink-faint">visto {fmt.relative(d.lastSeenAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="max-w-[62ch] text-xs text-ink-faint">
        Desconectar não apaga nada: seus dados ficam neste aparelho e a cópia fica no seu Drive para os outros aparelhos. Para apagar
        a cópia, abra o Google Drive no navegador, Configurações, Gerenciar apps, IMUNIXX, Excluir dados ocultos do app.
      </p>
    </div>
  );
}
