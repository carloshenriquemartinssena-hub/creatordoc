import type { PolicyAcceptance } from "@/modules/policy/policy";
import type { AiProvider } from "../ai/providers";
import type { Session } from "../session";
import type { ThemePref } from "../theme";
import { DEFAULT_NOTIFICATION_PREFS, type NotificationPrefs } from "../notifications";

/**
 * Typed user settings. Values are stored as JSON text in user_settings.
 * `backup.autoIntervalHours` is also read by the Rust core (auto backups).
 */
export interface Settings {
  "general.weekStartsOn": 0 | 1;
  /** Dark (default), light, or whatever Windows uses. */
  "appearance.theme": ThemePref;
  /** Which Windows notifications the app may show (Settings → Notificações). */
  "notifications.prefs": NotificationPrefs;
  "backup.autoIntervalHours": number;
  /** The Overview's "tell us about your content" prompt was dismissed. */
  "onboarding.profileDismissed": boolean;
  /** The Overview's "primeiros passos" checklist was hidden. */
  "onboarding.firstStepsDismissed": boolean;
  /** How the optional tour ended: done, closed at a step, or declined. Null: never offered. */
  "onboarding.tour": { status: "done" | "closed" | "declined"; step: number; at: number } | null;
  /** Look for a new version when the app starts (desktop only). */
  "updates.autoCheck": boolean;
  /** Version and date of the usage notice the person read and accepted. */
  "policy.accepted": PolicyAcceptance | null;
  /** The AI the analyses use, chosen in Configurações → Conexões de IA. */
  "ai.active": { provider: AiProvider; model: string } | null;
  /** When the person agreed to send content to each provider (first send). */
  "ai.consents": Partial<Record<AiProvider, number>>;
  /** Suggestions the person set aside in Ideias sem fim (keys, newest last). */
  "suggestions.dismissed": string[];
  /** Every module in the menu, instead of the short menu plus "Mais ferramentas". */
  "nav.allTools": boolean;
  /** Tools the person chose to hide from the menu (0.12). Still open from search; nothing is turned off. */
  "nav.hidden": string[];
  /** Store items the person marked "Quero" while the Store is a showcase (0.12). */
  "store.wishlist": string[];
  /** The person wants to be considered for the monthly highlights (0.12). Nothing is sent by the app. */
  "community.optIn": boolean;
  /** Read the highlights and the monthly showcase from the internet (0.13). */
  "community.online": boolean;
  /** Last feed read, so the screens work offline. */
  "community.feed": { text: string; at: number } | null;
  /** Month the person already applied for, and when. */
  "community.applied": { month: string; at: number } | null;
  /** What the Assistant may read and send with each question. */
  "assistant.context": AssistantContextChoice;
}

export interface AssistantContextChoice {
  profile: boolean;
  contents: boolean;
  ideas: boolean;
  calendar: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  "general.weekStartsOn": 0,
  "appearance.theme": "dark",
  "notifications.prefs": DEFAULT_NOTIFICATION_PREFS,
  "backup.autoIntervalHours": 24,
  "onboarding.profileDismissed": false,
  "onboarding.firstStepsDismissed": false,
  "onboarding.tour": null,
  "updates.autoCheck": true,
  "policy.accepted": null,
  "ai.active": null,
  "ai.consents": {},
  "suggestions.dismissed": [],
  "nav.allTools": false,
  "nav.hidden": [],
  "store.wishlist": [],
  "community.optIn": false,
  "community.online": true,
  "community.feed": null,
  "community.applied": null,
  "assistant.context": { profile: true, contents: true, ideas: true, calendar: true },
};

export async function loadSettings(s: Session): Promise<Settings> {
  const rows = await s.driver.select<{ key: string; value: string }>("SELECT key, value FROM user_settings");
  const out: Settings = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    if (!(r.key in DEFAULT_SETTINGS)) continue;
    try {
      (out as unknown as Record<string, unknown>)[r.key] = JSON.parse(r.value);
    } catch {
      // A malformed value falls back to the default instead of breaking the app.
    }
  }
  return out;
}

export async function saveSetting<K extends keyof Settings>(s: Session, key: K, value: Settings[K]): Promise<void> {
  await s.driver.batch([
    {
      sql: `INSERT INTO user_settings (key, value, updated_at) VALUES (?, ?, ?)
            ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      params: [key, JSON.stringify(value), s.now()],
    },
  ]);
}
