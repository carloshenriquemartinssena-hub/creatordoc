/**
 * Local notifications (spec §17, ADR 0013). Computed in the app from what is
 * in the database, shown by Windows while the IMUNIXX is open. No server, no
 * background service: with the app closed, nothing is sent.
 */
import { isDesktop } from "./native";
import type { ContentItem } from "./repos/content";

export interface NotificationPrefs {
  enabled: boolean;
  /** Publication coming up, `leadMinutes` before its time. */
  upcoming: boolean;
  leadMinutes: 15 | 60 | 180;
  /** Planned time passed and it is still not published; due day passed. */
  late: boolean;
  /** No backup in the last 7 days. */
  backup: boolean;
  /** A new version is ready. */
  updates: boolean;
  /** One content idea a day from the niche (Ideias sem fim). Missing in older saved prefs: on. */
  ideas?: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  enabled: true,
  upcoming: true,
  leadMinutes: 60,
  late: true,
  backup: true,
  updates: true,
  ideas: true,
};

export interface Notice {
  /** Same key, same notice: never shown twice. */
  key: string;
  title: string;
  body: string;
}

export interface NoticeInput {
  now: number;
  /** Local day, YYYY-MM-DD. */
  today: string;
  /** Minutes since local midnight. */
  minuteOfDay: number;
  items: ContentItem[];
  prefs: NotificationPrefs;
  /** Last finished backup (desktop only); undefined when unknown. */
  lastBackupAt?: number | null;
  /** Version waiting to be installed, if any. */
  updateVersion?: string | null;
  /** Today's idea title (Ideias sem fim), when the profile has a niche. */
  dailyIdea?: string | null;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MORNING = 9 * 60;

function open(item: ContentItem): boolean {
  return item.stage !== "published" && item.status !== "cancelled";
}

function lead(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.round(minutes / 60);
  return h === 1 ? "1 hora" : `${h} horas`;
}

export function computeNotices(input: NoticeInput): Notice[] {
  const { now, today, minuteOfDay, items, prefs } = input;
  if (!prefs.enabled) return [];
  const out: Notice[] = [];

  if (prefs.upcoming) {
    for (const it of items) {
      if (!open(it) || !it.schedule || it.scheduledAt == null) continue;
      if (it.schedule.minutes != null) {
        const until = it.scheduledAt - now;
        if (until > 0 && until <= prefs.leadMinutes * 60_000) {
          out.push({
            key: `upcoming:${it.id}:${it.scheduledAt}`,
            title: `Publicação em ${lead(Math.max(1, Math.round(until / 60_000)))}`,
            body: it.title,
          });
        }
      } else if (it.schedule.date === today && minuteOfDay >= MORNING) {
        out.push({ key: `today:${it.id}:${today}`, title: "Publicação planejada para hoje", body: it.title });
      }
    }
  }

  if (prefs.late) {
    const late: ContentItem[] = [];
    for (const it of items) {
      if (!open(it)) continue;
      const timedLate = it.schedule?.minutes != null && it.scheduledAt != null && it.scheduledAt < now && now - it.scheduledAt < 3 * DAY;
      const dueLate = !!it.due && it.due < today;
      if (timedLate || dueLate) late.push(it);
    }
    // One notice a day for everything late, never a flood.
    if (late.length === 1) {
      out.push({ key: `late:${today}`, title: "Conteúdo atrasado", body: `${late[0]!.title} ainda não foi publicado.` });
    } else if (late.length > 1) {
      out.push({
        key: `late:${today}`,
        title: `${late.length} conteúdos atrasados`,
        body: late
          .slice(0, 3)
          .map((i) => i.title)
          .join(" · ") + (late.length > 3 ? ` e mais ${late.length - 3}` : ""),
      });
    }
  }

  if (prefs.backup && input.lastBackupAt !== undefined) {
    const stale = input.lastBackupAt == null || now - input.lastBackupAt > 7 * DAY;
    if (stale && items.length > 0) {
      out.push({
        key: `backup:${today}`,
        title: "Faça um backup",
        body: input.lastBackupAt == null ? "Você ainda não tem nenhum backup." : "O último backup tem mais de 7 dias. Settings → Backup.",
      });
    }
  }

  if (prefs.updates && input.updateVersion) {
    out.push({
      key: `update:${input.updateVersion}`,
      title: `IMUNIXX ${input.updateVersion} disponível`,
      body: "Instale em Settings → Atualizações quando quiser.",
    });
  }
  if (prefs.ideas !== false && input.dailyIdea && minuteOfDay >= MORNING) {
    out.push({ key: `idea:${today}`, title: "Ideia de conteúdo para hoje", body: `${input.dailyIdea} · Mais ideias em Ideias sem fim.` });
  }
  return out;
}

/* ---- What was already shown on this computer. ---- */

const SENT = "imunixx.notified";

export function sentKeys(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SENT) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

export function markSent(keys: string[]): void {
  const all = [...sentKeys(), ...keys].slice(-400);
  try {
    localStorage.setItem(SENT, JSON.stringify(all));
  } catch {
    // ignore
  }
}

/* ---- Delivery: Windows notification on desktop, browser notification in the preview. ---- */

export type Permission = "granted" | "denied" | "default" | "unsupported";

export async function notificationPermission(): Promise<Permission> {
  if (isDesktop) {
    const { isPermissionGranted } = await import("@tauri-apps/plugin-notification");
    return (await isPermissionGranted()) ? "granted" : "default";
  }
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

export async function askPermission(): Promise<Permission> {
  if (isDesktop) {
    const { requestPermission } = await import("@tauri-apps/plugin-notification");
    return requestPermission();
  }
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.requestPermission();
}

export async function deliver(n: Notice): Promise<void> {
  if (isDesktop) {
    const { sendNotification } = await import("@tauri-apps/plugin-notification");
    sendNotification({ title: n.title, body: n.body });
    return;
  }
  if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification(n.title, { body: n.body });
}
