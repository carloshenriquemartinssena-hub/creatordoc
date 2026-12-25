import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { qk, useInvalidate } from "@/app/queries";
import { Button } from "@/components/ui/Button";
import { errorMessage, toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/time";
import { isAndroidApp, isDesktop } from "@/services/native";
import { sync, type SyncDifference, type SyncStatus } from "@/services/sync";
import { entityLabel, fieldLabel, valueText } from "./differences";

/** What goes to the user's Drive, said before they connect (no hidden traffic). */
export function WhatTravels() {
  return (
    <ul className="max-w-[62ch] list-disc space-y-1 pl-5 text-xs leading-relaxed text-ink-muted">
      <li>
        Vai para uma <strong className="font-medium text-ink">pasta oculta do IMUNIXX no seu Google Drive</strong>: ideias, conteúdos
        (título, descrição, hashtags, roteiro), calendário, tarefas, séries, etiquetas, perfil (foto, nome, @, nicho), metas,
        carrosséis, publicações, autópsias do Desflopa, conversas do Assistente e as suas preferências (menu, lista de desejos).
      </li>
      <li>
        Se os dois aparelhos mudarem a mesma coisa, nada se perde: campo vazio é preenchido com o do outro, listas e textos somam, e
        quando os dois têm um título ou @ diferente, fica o mais novo e o outro aparece em <strong className="font-medium text-ink">Diferenças</strong> para você escolher.
      </li>
      <li>
        Vídeos e imagens só vão se você ligar <strong className="font-medium text-ink">Levar também os arquivos</strong>. Não vão: os
        ajustes deste aparelho (tema, notificações), a licença e as chaves de IA.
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
      <FilesPanel s={s} />
      <DifferencesPanel />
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

/** Videos and images through the Drive too: the person's choice, per device. */
function FilesPanel({ s }: { s: SyncStatus }) {
  const invalidate = useInvalidate();
  const [busy, setBusy] = useState(false);
  const f = s.files;
  async function toggle(on: boolean) {
    setBusy(true);
    try {
      await sync.setFiles(on);
      toast.ok(on ? "Os arquivos começam a ir na próxima sincronização." : "Os arquivos não vão mais a partir deste aparelho.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
      await invalidate("sync");
    }
  }
  const last = f.last;
  let line: string | null = null;
  if (f.enabled) {
    if (f.running) line = "Levando arquivos…";
    else if (f.waitingWifi) line = "Esperando o Wi-Fi para levar os arquivos (o celular não gasta seus dados).";
    else if (last?.error) line = last.error;
    else if (last) {
      const parts = [
        last.uploaded ? fmt.count(last.uploaded, "enviado", "enviados") : "",
        last.downloaded ? fmt.count(last.downloaded, "recebido", "recebidos") : "",
        last.skipped ? fmt.count(last.skipped, "ficou de fora (acima de 500 MB ou ainda indisponível)", "ficaram de fora (acima de 500 MB ou ainda indisponíveis)") : "",
      ].filter(Boolean);
      line = `${parts.length ? parts.join(" · ") : "Arquivos em dia"} · ${fmt.relative(last.at)}`;
    } else line = "Os arquivos vão na próxima sincronização.";
  }
  return (
    <div className="rounded-ctl border border-line p-3">
      <label className={cn("flex items-start gap-3", busy && "opacity-60")}>
        <input
          type="checkbox"
          checked={f.enabled}
          disabled={busy}
          onChange={(e) => void toggle(e.target.checked)}
          className="mt-0.5 size-4 accent-[var(--color-tally)]"
        />
        <span className="min-w-0">
          <span className="block text-sm">Levar também os arquivos (vídeos e imagens)</span>
          <span className="mt-0.5 block max-w-[62ch] text-xs leading-relaxed text-ink-faint">
            Os arquivos que você usou no app vão para o seu Google Drive e aparecem no outro aparelho (até 500 MB cada). Usa o espaço da
            sua conta Google; no celular, só no Wi-Fi. Os recebidos ficam em{" "}
            {isAndroidApp ? "Download/IMUNIXX" : "Documentos/IMUNIXX"}. Nada é apagado dos aparelhos.
          </span>
        </span>
      </label>
      {line && <p className={cn("mt-2 pl-7 text-xs", last?.error && !f.running ? "text-danger" : "text-ink-muted")}>{line}</p>}
    </div>
  );
}

/** Fields both devices filled differently: the newer stayed; the other can be used with one tap. */
function DifferencesPanel() {
  const invalidate = useInvalidate();
  const list = useQuery({ queryKey: [...qk.sync, "differences"], queryFn: sync.differences, staleTime: 0 });
  const [busy, setBusy] = useState<number | null>(null);
  const items = list.data ?? [];
  if (items.length === 0) return null;

  async function act(d: SyncDifference, use: boolean) {
    setBusy(d.id);
    try {
      if (use) {
        await sync.useDifference(d.id);
        toast.ok(`${fieldLabel(d.field)} trocado. O valor anterior continua aqui, se mudar de ideia.`);
      } else {
        await sync.dismissDifference(d.id);
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
      await invalidate("sync");
    }
  }

  return (
    <div>
      <div className="text-xs font-medium text-ink-muted">Diferenças entre aparelhos ({items.length})</div>
      <p className="mt-0.5 max-w-[62ch] text-xs text-ink-faint">
        Os dois aparelhos preencheram o mesmo campo de jeitos diferentes. Ficou o mais novo; o outro está guardado aqui.
      </p>
      <ul className="mt-2 space-y-2">
        {items.map((d) => (
          <li key={d.id} className="rounded-ctl border border-line p-3">
            <div className="text-xs text-ink-muted">
              {entityLabel(d.entity)}
              {d.subject ? <> · <span className="text-ink">{d.subject}</span></> : null} · {fieldLabel(d.field)}
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <DiffValue label="Está agora" d={d} v={d.kept} />
              <DiffValue label={`Do outro aparelho${d.otherDevice ? ` (${d.otherDevice})` : ""} · ${fmt.relative(d.otherAt)}`} d={d} v={d.other} />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Button size="sm" variant="primary" disabled={busy !== null} onClick={() => void act(d, true)}>
                Usar o do outro aparelho
              </Button>
              <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void act(d, false)}>
                Manter como está
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DiffValue({ label, d, v }: { label: string; d: SyncDifference; v: unknown }) {
  return (
    <div className="min-w-0 rounded-ctl bg-lane px-2.5 py-2">
      <div className="text-[11px] text-ink-faint">{label}</div>
      {d.field === "avatar" && typeof v === "string" && v.startsWith("data:image/") ? (
        <img src={v} alt="" className="mt-1 size-12 rounded-full object-cover" />
      ) : (
        <div className="mt-0.5 line-clamp-4 whitespace-pre-wrap break-words text-sm">{valueText(d, v)}</div>
      )}
    </div>
  );
}
