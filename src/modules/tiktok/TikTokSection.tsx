import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { qk, useInvalidate } from "@/app/queries";
import { Button } from "@/components/ui/Button";
import { errorMessage, toast } from "@/components/ui/Toast";
import { isAndroidApp, isDesktop } from "@/services/native";
import { TIKTOK_SCOPES, tiktok, tiktokApi } from "@/services/tiktok";

/** What connecting allows and what never happens, said before connecting. */
export function TikTokTerms() {
  return (
    <ul className="max-w-[62ch] list-disc space-y-1 pl-5 text-xs leading-relaxed text-ink-muted">
      {TIKTOK_SCOPES.map((s) => (
        <li key={s.scope}>
          Permite {s.text} <span className="text-ink-faint">({s.scope})</span>.
        </li>
      ))}
      <li>
        O IMUNIXX <strong className="font-medium text-ink">nunca publica</strong> por você: o vídeo chega como rascunho e você termina
        (legenda, música, quem pode ver) e publica no app do TikTok.
      </li>
      <li>Só sai do aparelho o vídeo que você mandar, na hora em que mandar. Não passa por nenhum servidor do IMUNIXX.</li>
      <li>O acesso fica no cofre do Windows, nunca no banco do IMUNIXX nem nos backups. Desconectar apaga e cancela o acesso.</li>
    </ul>
  );
}

/** Settings → TikTok. */
export function TikTokSection() {
  const invalidate = useInvalidate();
  const status = useQuery({ queryKey: qk.tiktok, queryFn: tiktok.status, staleTime: 60_000, enabled: tiktokApi });
  const [connecting, setConnecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const s = status.data;

  if (isAndroidApp) {
    return (
      <p className="max-w-[62ch] text-sm text-ink-muted">
        No celular não é preciso conectar: no Publisher, o botão <strong className="font-medium text-ink">Enviar para o TikTok</strong>{" "}
        entrega o vídeo ao app do TikTok deste aparelho, e você termina e publica por lá.
      </p>
    );
  }
  if (!isDesktop) {
    return <p className="text-sm text-ink-muted">A conexão com o TikTok funciona no aplicativo para Windows.</p>;
  }
  const lead = (
    <p className="max-w-[62ch] text-sm text-ink-muted">
      Não é preciso conectar: no Publisher, <strong className="font-medium text-ink">Enviar para o TikTok</strong> copia a legenda,
      mostra o vídeo na pasta e abre a página de envio do TikTok no navegador.
    </p>
  );
  if (status.isError) return <p className="text-sm text-danger">{errorMessage(status.error)}</p>;
  if (!s) return null;
  if (!s.available) return lead;

  async function connect() {
    setConnecting(true);
    try {
      const name = await tiktok.connect();
      toast.ok(`TikTok conectado: ${name}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setConnecting(false);
      await invalidate("tiktok");
    }
  }

  async function disconnect() {
    setBusy(true);
    try {
      await tiktok.disconnect();
      toast.ok("TikTok desconectado e acesso cancelado");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
      await invalidate("tiktok");
    }
  }

  if (!s.connected) {
    const connectUi = (
      <div className="space-y-4">
        <TikTokTerms />
        <div className="flex items-center gap-2">
          {connecting ? (
            <>
              <span className="text-xs text-ink-muted">Aguardando o navegador…</span>
              <Button size="sm" variant="ghost" onClick={() => void tiktok.cancelConnect()}>
                Cancelar
              </Button>
            </>
          ) : (
            <Button size="sm" variant="primary" onClick={() => void connect()}>
              Conectar TikTok
            </Button>
          )}
        </div>
        <p className="max-w-[62ch] text-xs text-ink-faint">
          O navegador abre a página oficial do TikTok. Entre na sua conta, confira as permissões e autorize; depois volte para o IMUNIXX.
        </p>
      </div>
    );
    if (!s.sandbox) return connectUi;
    // Sandbox keys: only the TikTok test accounts registered by the developer can log in.
    return (
      <div className="space-y-3">
        {lead}
        <details className="group">
          <summary className="cursor-pointer text-xs text-ink-muted hover:text-ink">Conta de teste do TikTok (envio direto para rascunhos)</summary>
          <div className="mt-3">{connectUi}</div>
        </details>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 max-md:flex-wrap">
        {s.avatar ? (
          <img src={s.avatar} alt="" className="size-10 shrink-0 rounded-full border border-line object-cover" />
        ) : (
          <span className="grid size-10 shrink-0 place-items-center rounded-full border border-line text-sm text-ink-muted" aria-hidden>
            {(s.displayName || "?").slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm">
            Conectado como <span className="font-medium">{s.displayName || "sua conta do TikTok"}</span>
          </div>
          <div className="mt-0.5 text-xs text-ink-muted">
            {s.canUpload
              ? "No Publisher, use Enviar para o TikTok: o vídeo vai para a caixa de entrada do app como rascunho."
              : "A permissão de enviar vídeos ficou desmarcada. Conecte de novo e deixe-a marcada para enviar pelo Publisher."}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {!s.canUpload && (
            <Button size="sm" variant="primary" disabled={connecting} onClick={() => void connect()}>
              {connecting ? "Aguardando…" : "Conectar de novo"}
            </Button>
          )}
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void disconnect()}>
            Desconectar
          </Button>
        </div>
      </div>
    </div>
  );
}
