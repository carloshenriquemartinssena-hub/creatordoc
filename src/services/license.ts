import { isDesktop, native } from "./native";

/** What the desktop core says about this copy (src-tauri/src/license/mod.rs). */
export interface LicenseStatus {
  state: "licensed" | "trial" | "expired";
  /** How this copy was installed. */
  channel: "direct" | "store";
  /** How it was licensed. */
  source: "key" | "store" | null;
  licensedTo: string | null;
  licensedEmail: string | null;
  platform: string | null;
  issuedAt: number | null;
  trialDays: number;
  /** Exact end of the free trial, epoch ms. */
  trialEndsAt: number | null;
  now: number;
  /** The computer's clock is behind a time the app already saw. */
  clockBehind: boolean;
  storeProductId: string;
}

export interface LicenseTransport {
  /** null: no license applies (browser preview). */
  status(recheckStore?: boolean): Promise<LicenseStatus | null>;
  activate(key: string): Promise<LicenseStatus>;
  openStore(): Promise<void>;
}

const desktop: LicenseTransport = {
  status: (recheckStore = false) =>
    native.call<LicenseStatus>("license_status", { recheckStore }),
  activate: (key) => native.call<LicenseStatus>("license_activate", { key }),
  openStore: () => native.call("license_open_store"),
};

const none: LicenseTransport = {
  status: async () => null,
  activate: () =>
    Promise.reject(
      new Error("A licença é ativada no aplicativo para Windows."),
    ),
  openStore: async () => {},
};

/**
 * Development preview only (`pnpm dev`, never in a build): `?licenca=teste`,
 * `?licenca=fim` (ends in two minutes) or `?licenca=expirada` shows the trial
 * and the lock screen in the browser. Any text starting with IMX1. activates.
 */
function preview(mode: string): LicenseTransport {
  const start = Date.now();
  const ends =
    mode === "expirada"
      ? start - 1000
      : mode === "fim"
        ? start + 120_000
        : start + 12 * 86_400_000 + 3_600_000;
  let current: LicenseStatus = {
    state: "trial",
    channel:
      new URLSearchParams(location.search).get("canal") === "store"
        ? "store"
        : "direct",
    source: null,
    licensedTo: null,
    licensedEmail: null,
    platform: null,
    issuedAt: null,
    trialDays: 15,
    trialEndsAt: ends,
    now: start,
    clockBehind: false,
    storeProductId: "9NVTNN5HM0BW",
  };
  return {
    async status() {
      const now = Date.now();
      if (current.state !== "licensed")
        current = { ...current, now, state: now < ends ? "trial" : "expired" };
      return current;
    },
    async activate(key) {
      if (!key.trim().startsWith("IMX1."))
        throw new Error(
          "Esta chave não é válida. Confira se copiou a chave inteira, do IMX1 até o fim.",
        );
      current = {
        ...current,
        state: "licensed",
        source: "key",
        licensedTo: "Pré-visualização",
        licensedEmail: "preview@example.com",
        platform: "manual",
      };
      return current;
    },
    async openStore() {},
  };
}

function initial(): LicenseTransport {
  if (isDesktop) return desktop;
  if (import.meta.env.DEV && typeof location !== "undefined") {
    const mode = new URLSearchParams(location.search).get("licenca");
    if (mode) return preview(mode);
  }
  return none;
}

let transport: LicenseTransport = initial();

export const license = {
  status: (recheckStore?: boolean) => transport.status(recheckStore),
  activate: (key: string) => transport.activate(key),
  openStore: () => transport.openStore(),
};

/** Tests only. */
export function setLicenseTransport(t: LicenseTransport | null) {
  transport = t ?? initial();
}

export interface TrialLeft {
  ms: number;
  days: number;
  hours: number;
  /** Short text: "12 dias", "2 dias", "5 h", "18 min". */
  label: string;
  /** Three days or less. */
  soon: boolean;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export function trialLeft(endsAt: number, now: number): TrialLeft {
  const ms = Math.max(0, endsAt - now);
  const days = Math.floor(ms / DAY);
  const hours = Math.floor((ms % DAY) / HOUR);
  let label: string;
  if (ms >= 2 * DAY) label = `${Math.ceil(ms / DAY)} dias`;
  else if (ms >= DAY) label = hours ? `1 dia e ${hours} h` : "1 dia";
  else if (ms >= HOUR) label = `${Math.floor(ms / HOUR)} h`;
  else label = `${Math.max(1, Math.ceil(ms / 60_000))} min`;
  return { ms, days, hours, label, soon: ms <= 3 * DAY };
}

/** Longest a browser timer can wait (about 24.8 days). */
const MAX_TIMER = 2 ** 31 - 1;

/** Delay until the trial ends, for a timer; null when it already ended. */
export function msUntil(endsAt: number, now: number): number | null {
  const ms = endsAt - now;
  return ms <= 0 ? null : Math.min(ms, MAX_TIMER);
}

export const PLATFORM_LABEL: Record<string, string> = {
  hotmart: "Hotmart",
  kiwify: "Kiwify",
  ticto: "Ticto",
  manual: "venda direta",
};
