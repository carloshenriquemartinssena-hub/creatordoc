import { createContext, useContext } from "react";
import type { Session } from "@/services/session";
import type { Settings } from "@/services/repos/settings";

export interface AppContextValue {
  session: Session;
  settings: Settings;
  appVersion: string;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const v = useContext(AppContext);
  if (!v) throw new Error("useApp fora do AppContext");
  return v;
}

export const useSession = () => useApp().session;
