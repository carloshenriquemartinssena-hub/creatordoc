import { BrandLockup } from "@/components/ui/Brand";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { LICENSE_PRICE } from "@/app/links";
import { Button } from "@/components/ui/Button";
import { toast, Toaster } from "@/components/ui/Toast";
import { fmt } from "@/lib/time";
import { msUntil, trialLeft, type LicenseStatus } from "@/services/license";
import { ExportSection } from "@/modules/settings/Settings";
import {
  ActivateKey,
  BuyActions,
  ClockNote,
  effectiveNow,
  HowItWorks,
  useLicense,
} from "./parts";

/** How often the gate looks at the clock, for computers that slept past the end. */
const CHECK_EVERY = 30_000;

/**
 * Puts the lock screen in front of the app when the trial is over. The data
 * stays where it is, and the lock screen still exports it.
 */
export function LicenseGate({ children }: { children: ReactNode }) {
  const { data, isError, refetch } = useLicense();
  const warned = useRef(false);
  const endsAt = data?.state === "trial" ? data.trialEndsAt : null;

  // The core decides; the gate only asks again when the end has come.
  useEffect(() => {
    if (endsAt == null) return;
    const ask = () => void refetch();
    const wait = msUntil(endsAt, Date.now());
    const timer = wait == null ? null : setTimeout(ask, wait + 500);
    const poll = setInterval(() => {
      if (Date.now() >= endsAt) ask();
    }, CHECK_EVERY);
    if (wait == null) ask();
    return () => {
      if (timer) clearTimeout(timer);
      clearInterval(poll);
    };
  }, [endsAt, refetch]);

  // A clock behind a time already seen is believed again after a day of its
  // own time (src-tauri/src/license/mod.rs): look again now and then.
  const clockBehind = data?.clockBehind ?? false;
  useEffect(() => {
    if (!clockBehind) return;
    const t = setInterval(() => void refetch(), 15 * 60_000);
    return () => clearInterval(t);
  }, [clockBehind, refetch]);

  // Once per start, in the last three days.
  useEffect(() => {
    if (
      !data ||
      data.state !== "trial" ||
      data.trialEndsAt == null ||
      warned.current
    )
      return;
    const left = trialLeft(data.trialEndsAt, effectiveNow(data));
    if (!left.soon) return;
    warned.current = true;
    const t = setTimeout(
      () =>
        toast.ok(
          `Seu teste grátis termina em ${left.label} (${fmt.dateTime(data.trialEndsAt!)}).`,
          {
            label: "Ver licença",
            run: () => {
              location.hash = "#/settings/license";
            },
          },
        ),
      2500,
    );
    return () => clearTimeout(t);
  }, [data]);

  // A failure to read the license never locks a user out of their own work.
  if (isError) return <>{children}</>;
  if (data === undefined) return null;
  // The app stays mounted under the lock: whatever was being typed when the
  // trial ended is still there after a key is activated.
  return (
    <>
      {children}
      {data?.state === "expired" && <LockScreen status={data} />}
    </>
  );
}

/**
 * A modal <dialog> over the whole window: the app behind it cannot be used,
 * Esc does not close it, and the app's keyboard shortcuts stay off.
 */
export function LockScreen({ status }: { status: LicenseStatus }) {
  const [showKey, setShowKey] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  const days = status.trialDays;
  return (
    <dialog
      ref={ref}
      aria-labelledby="lock-title"
      onCancel={(e) => e.preventDefault()}
      onKeyDown={(e) => e.stopPropagation()}
      className="m-0 h-full max-h-none w-full max-w-none bg-canvas p-0 text-ink backdrop:bg-canvas"
    >
      <div className="h-full overflow-y-auto">
        <div className="mx-auto w-full max-w-[600px] px-8 py-14">
          <BrandLockup size={28} nameClassName="condensed text-[17px]" className="mb-8" />
          <h1
            id="lock-title"
            className="condensed text-[26px] leading-tight font-semibold"
          >
            Seu teste grátis terminou
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            Foram {days} dias com o IMUNIXX completo
            {status.trialEndsAt
              ? `, até ${fmt.dateTime(status.trialEndsAt)}`
              : ""}
            . Para continuar usando, adquira o acesso vitalício.
          </p>
          {status.clockBehind && <ClockNote />}

          <div className="mt-7 flex items-baseline gap-3 border-y border-line py-4">
            <span className="condensed tabular text-[28px] font-semibold whitespace-nowrap text-tally">
              {LICENSE_PRICE}
            </span>
            <span className="text-sm text-ink-muted">
              pagamento único · sem mensalidade · todas as atualizações e
              módulos futuros inclusos
            </span>
          </div>

          <h2 className="mt-7 text-sm font-semibold">Como funciona</h2>
          <div className="mt-3">
            <HowItWorks status={status} />
          </div>

          <div className="mt-7">
            <BuyActions status={status} />
          </div>

          <div className="mt-6">
            {showKey ? (
              <ActivateKey
                autoFocus
                onDone={(s) =>
                  s.state === "licensed" &&
                  toast.ok("Acesso vitalício ativado. Obrigado!")
                }
              />
            ) : (
              <Button
                variant="ghost"
                className="-ml-3"
                onClick={() => setShowKey(true)}
              >
                Tenho uma chave
              </Button>
            )}
          </div>

          <div className="mt-10 border-t border-line pt-5">
            <p className="text-sm text-ink-muted">
              Seus dados continuam neste computador e nada foi apagado. Você
              pode levá-los com você a qualquer momento.
            </p>
            {showExport ? (
              <div className="mt-3">
                <ExportSection />
              </div>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="mt-2 -ml-2"
                onClick={() => setShowExport(true)}
              >
                Exportar meus dados
              </Button>
            )}
          </div>
        </div>
        <Toaster />
      </div>
    </dialog>
  );
}
