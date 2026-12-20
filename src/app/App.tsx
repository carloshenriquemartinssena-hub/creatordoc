import { BrandMark } from "@/components/ui/Brand";
import { useCallback, useEffect, useRef, useState } from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { AppShell } from "@/layouts/AppShell";
import { errorMessage, toast } from "@/components/ui/Toast";
import { TauriDriver } from "@/services/db/tauri";
import type { SqlDriver } from "@/services/db/types";
import { isDesktop, native, type AppStatus } from "@/services/native";
import { createSession, type Session } from "@/services/session";
import { loadSettings } from "@/services/repos/settings";
import { setUpdatesManagedByStore } from "@/services/updates";
import { applyTheme, followSystem } from "@/services/theme";
import { qk } from "./queries";
import { AppContext } from "./session-context";
import { RecoveryScreen } from "./RecoveryScreen";
import { LicenseGate } from "@/modules/license/LicenseGate";
import { useSyncBridge } from "@/services/sync";

const queryClient = new QueryClient({
  defaultOptions: {
    // Local database: data is never stale behind the user's back; writes invalidate.
    queries: { staleTime: Infinity, retry: false, refetchOnWindowFocus: false },
  },
});

type Boot =
  | { state: "loading" }
  | { state: "ready"; session: Session; appVersion: string }
  | { state: "recovery"; status: AppStatus }
  | { state: "error"; message: string };

async function openDriver(): Promise<SqlDriver> {
  if (isDesktop) return new TauriDriver();
  const { openBrowserDriver } = await import("@/services/db/browser");
  return openBrowserDriver();
}

function Ready({ session, appVersion }: { session: Session; appVersion: string }) {
  const settings = useQuery({ queryKey: qk.settings, queryFn: () => loadSettings(session) });
  const theme = settings.data?.["appearance.theme"];
  useSyncBridge();
  useEffect(() => {
    if (!theme) return;
    applyTheme(theme);
    return followSystem(theme);
  }, [theme]);
  if (!settings.data) return null;
  return (
    <AppContext.Provider value={{ session, settings: settings.data, appVersion }}>
      <LicenseGate>
        <AppShell />
      </LicenseGate>
    </AppContext.Provider>
  );
}

export function App() {
  const [boot, setBoot] = useState<Boot>({ state: "loading" });
  const starting = useRef(false);

  const start = useCallback(async () => {
    if (starting.current) return;
    starting.current = true;
    try {
      let appVersion = `${__APP_VERSION__} (navegador)`;
      let legacyImported = false;
      if (isDesktop) {
        const status = await native.appStatus();
        setUpdatesManagedByStore(status.distribution === "store");
        if (!status.database.ready) {
          setBoot({ state: "recovery", status });
          return;
        }
        appVersion = status.appVersion;
        legacyImported = status.legacyDataImported;
      }
      const session = await createSession(await openDriver());
      setBoot({ state: "ready", session, appVersion });
      if (legacyImported) {
        setTimeout(
          () =>
            toast.ok("Seus dados do CreatorDoc vieram junto. A versão antiga pode ser desinstalada no Windows.", {
              label: "Entendi",
              run: () => {},
            }),
          1500,
        );
      }
    } catch (e) {
      setBoot({ state: "error", message: errorMessage(e) });
    } finally {
      starting.current = false;
    }
  }, []);

  useEffect(() => {
    void start();
  }, [start]);

  return (
    <QueryClientProvider client={queryClient}>
      {boot.state === "ready" && <Ready session={boot.session} appVersion={boot.appVersion} />}
      {boot.state === "recovery" && (
        <RecoveryScreen
          status={boot.status}
          onRecovered={() => {
            queryClient.clear();
            void start();
          }}
        />
      )}
      {boot.state === "error" && (
        <div className="flex h-full items-center justify-center p-8">
          <div className="max-w-md">
            <BrandMark size={36} className="mb-4" />
            <h1 className="condensed text-[22px] font-semibold">O IMUNIXX não conseguiu iniciar</h1>
            <p className="mt-2 text-sm text-ink-muted">{boot.message}</p>
            <button type="button" onClick={() => void start()} className="mt-5 text-sm text-tally hover:underline">
              Tentar novamente
            </button>
          </div>
        </div>
      )}
    </QueryClientProvider>
  );
}
