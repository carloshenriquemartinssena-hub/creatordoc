import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { LICENSE_PRICE, PURCHASE_URL } from "@/app/links";
import { qk } from "@/app/queries";
import { navigate } from "@/app/router";
import { Button } from "@/components/ui/Button";
import { errorMessage } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { fmt } from "@/lib/time";
import {
  license,
  PLATFORM_LABEL,
  trialLeft,
  type LicenseStatus,
} from "@/services/license";
import { openExternal } from "@/services/native";

export function useLicense() {
  return useQuery({ queryKey: qk.license, queryFn: () => license.status() });
}

/** The time to count from: never before a time the core already saw. */
export function effectiveNow(s: LicenseStatus) {
  return Math.max(Date.now(), s.now);
}

function useSetStatus() {
  const qc = useQueryClient();
  return (s: LicenseStatus) => qc.setQueryData(qk.license, s);
}

/** "Comprar" and, for Store copies, "Já comprei, verificar". */
export function BuyActions({
  status,
  size = "md",
}: {
  status: LicenseStatus;
  size?: "sm" | "md";
}) {
  const setStatus = useSetStatus();
  const [checking, setChecking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const store = status.channel === "store";

  async function recheck() {
    setChecking(true);
    setNote(null);
    try {
      const s = await license.status(true);
      if (s) setStatus(s);
      if (s?.state !== "licensed") {
        setNote(
          "A Microsoft Store ainda não mostra a compra. Se acabou de comprar, espere um minuto e tente de novo.",
        );
      }
    } catch (e) {
      setNote(errorMessage(e));
    } finally {
      setChecking(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          size={size}
          onClick={() =>
            store ? void license.openStore() : openExternal(PURCHASE_URL)
          }
        >
          Comprar acesso vitalício · {LICENSE_PRICE}
        </Button>
        {store && (
          <Button
            size={size}
            disabled={checking}
            onClick={() => void recheck()}
          >
            {checking ? "Verificando…" : "Já comprei, verificar"}
          </Button>
        )}
      </div>
      {note && <p className="mt-2 text-xs text-ink-muted">{note}</p>}
    </div>
  );
}

/** Field where the key from the e-mail is pasted. */
export function ActivateKey({
  onDone,
  autoFocus,
}: {
  onDone?: (s: LicenseStatus) => void;
  autoFocus?: boolean;
}) {
  const setStatus = useSetStatus();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const s = await license.activate(text);
      setStatus(s);
      onDone?.(s);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label htmlFor="license-key" className="text-sm">
        Chave de licença
      </label>
      <textarea
        id="license-key"
        autoFocus={autoFocus}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        spellCheck={false}
        autoComplete="off"
        placeholder="IMX1.…"
        className="mt-1.5 w-full resize-none rounded-ctl border border-line-strong bg-canvas px-2.5 py-2 font-mono text-xs break-all text-ink outline-none placeholder:text-ink-faint focus:border-tally/70 focus:ring-2 focus:ring-tally/15"
      />
      <p className="mt-1 text-xs text-ink-faint">
        Ela chegou no seu e-mail logo depois da compra. Copie do IMX1 até o fim.
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" className="mt-3" disabled={busy || !text.trim()}>
        {busy ? "Conferindo…" : "Ativar"}
      </Button>
    </form>
  );
}

/** How buying works, in three steps, for the way this copy was installed. */
export function HowItWorks({ status }: { status: LicenseStatus }) {
  const steps =
    status.channel === "store"
      ? [
          "Abra a página do IMUNIXX na Microsoft Store e compre com a sua conta Microsoft.",
          "Volte aqui e clique em Já comprei, verificar.",
          "Pronto: o IMUNIXX abre direto, também em outros computadores com a mesma conta.",
        ]
      : [
          "Compre pelo botão abaixo, na Hotmart, na Kiwify ou na Ticto.",
          "A chave de licença chega no seu e-mail assim que o pagamento é confirmado.",
          "Cole a chave em Tenho uma chave. O IMUNIXX libera na hora, sem precisar de internet.",
        ];
  return (
    <ol className="space-y-2">
      {steps.map((t, i) => (
        <li
          key={t}
          className="flex gap-3 text-sm leading-relaxed text-ink-muted"
        >
          <span className="tabular mt-px flex size-5 shrink-0 items-center justify-center rounded-full border border-line-strong text-[11px] text-ink">
            {i + 1}
          </span>
          {t}
        </li>
      ))}
    </ol>
  );
}

/** Sidebar footer: days left in the trial. */
export function TrialChip() {
  const { data } = useLicense();
  if (!data || data.state !== "trial" || data.trialEndsAt == null) return null;
  const left = trialLeft(data.trialEndsAt, effectiveNow(data));
  return (
    <button
      type="button"
      onClick={() => navigate({ module: "settings", item: "license" })}
      title={`O teste grátis termina em ${fmt.dateTime(data.trialEndsAt)}`}
      className={cn(
        "mb-1.5 flex w-full items-center gap-2 text-left hover:text-ink",
        left.soon ? "text-ink-muted" : "",
      )}
    >
      <span
        className={cn(
          "size-1.5 shrink-0 rounded-full",
          left.soon ? "bg-tally" : "bg-ink-faint",
        )}
        aria-hidden
      />
      Teste grátis · <span className="tabular">{left.label}</span>
    </button>
  );
}

/** Settings → Licença. */
export function LicenseSection() {
  const { data, isError } = useLicense();
  const [showKey, setShowKey] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);

  if (isError)
    return (
      <p className="text-sm text-ink-muted">
        Não foi possível ler a licença agora.
      </p>
    );
  if (data === undefined) return null;
  if (data === null) {
    return (
      <p className="text-sm text-ink-muted">
        A licença vale para o aplicativo instalado (Windows ou Android). A pré-visualização no
        navegador não precisa dela.
      </p>
    );
  }

  if (data.state === "licensed") {
    return (
      <div className="space-y-1">
        <p className="text-sm">
          <span className="font-semibold">Acesso vitalício ativo.</span>{" "}
          <span className="text-ink-muted">
            Todas as atualizações e módulos futuros já estão inclusos.
          </span>
        </p>
        {data.source === "store" ? (
          <p className="text-sm text-ink-muted">
            Comprado na Microsoft Store, ligado à sua conta Microsoft.
          </p>
        ) : (
          <p className="text-sm text-ink-muted">
            Licenciado para {data.licensedTo}
            {data.licensedEmail ? ` (${data.licensedEmail})` : ""}
            {data.platform
              ? `, ${PLATFORM_LABEL[data.platform] ?? data.platform}`
              : ""}
            {data.issuedAt ? `, em ${fmt.date(data.issuedAt)}` : ""}.
          </p>
        )}
      </div>
    );
  }

  const ends = data.trialEndsAt;
  const left = ends != null ? trialLeft(ends, effectiveNow(data)) : null;
  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm">
          {data.state === "trial" && left ? (
            <>
              <span className="font-semibold">
                Teste grátis: faltam {left.label}.
              </span>{" "}
              <span className="text-ink-muted">
                Termina em {fmt.dateTime(ends!)}.
              </span>
            </>
          ) : (
            <span className="font-semibold">O teste grátis terminou.</span>
          )}
        </p>
        <p className="mt-1 max-w-[62ch] text-sm text-ink-muted">
          Depois do teste, o IMUNIXX continua com o acesso vitalício: um
          pagamento único de {LICENSE_PRICE}, sem mensalidade. Seus dados ficam
          sempre no seu computador, com ou sem licença.
        </p>
        {data.clockBehind && <ClockNote />}
      </div>
      <HowItWorks status={data} />
      <BuyActions status={data} />
      {showKey ? (
        <div className="max-w-[520px]">
          <ActivateKey autoFocus />
        </div>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2"
          onClick={() => setShowKey(true)}
        >
          Tenho uma chave
        </Button>
      )}
    </div>
  );
}

export function ClockNote() {
  return (
    <p className="mt-2 text-sm text-ink-muted">
      O relógio do aparelho está antes da última vez que o IMUNIXX abriu.
      Confira a data e a hora do sistema. Se elas já estiverem certas, o IMUNIXX
      volta a confiar no relógio em até 24 horas.
    </p>
  );
}
