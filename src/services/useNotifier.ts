import { useEffect, useRef } from "react";
import { useApp } from "@/app/session-context";
import { localDate } from "@/lib/time";
import { isDesktop, native } from "./native";
import { computeNotices, deliver, markSent, notificationPermission, sentKeys } from "./notifications";
import { listBoard } from "./repos/content";
import { getProfile } from "./repos/profile";
import { ideaOfTheDay } from "./suggestions";
import { useUpdateState } from "./updates";

const EVERY_MS = 60_000;

/** Looks once a minute for something worth a Windows notification. */
export function useNotifier() {
  const { session, settings } = useApp();
  const prefs = settings["notifications.prefs"];
  const update = useUpdateState();
  const updateVersion = update.status === "available" ? update.version : null;
  const dismissed = settings["suggestions.dismissed"];
  const latest = useRef({ prefs, updateVersion, dismissed });
  latest.current = { prefs, updateVersion, dismissed };

  useEffect(() => {
    if (!prefs.enabled) return;
    let stopped = false;
    async function tick() {
      try {
        if ((await notificationPermission()) !== "granted") return;
        const now = session.now();
        const d = new Date(now);
        let lastBackupAt: number | null | undefined;
        if (isDesktop) {
          const backups = await native.backupList();
          lastBackupAt = backups.filter((b) => b.kind === "manual" || b.kind === "auto").reduce<number | null>((m, b) => Math.max(m ?? 0, b.createdAt), null);
        }
        const today = localDate(now);
        let dailyIdea: string | null = null;
        if (latest.current.prefs.ideas !== false) {
          const profile = await getProfile(session);
          dailyIdea = ideaOfTheDay({ profile, day: today, dismissed: new Set(latest.current.dismissed) })?.title ?? null;
        }
        const notices = computeNotices({
          now,
          today,
          minuteOfDay: d.getHours() * 60 + d.getMinutes(),
          items: await listBoard(session),
          prefs: latest.current.prefs,
          lastBackupAt,
          updateVersion: latest.current.updateVersion,
          dailyIdea,
        });
        const sent = sentKeys();
        const fresh = notices.filter((n) => !sent.has(n.key));
        if (stopped || !fresh.length) return;
        markSent(fresh.map((n) => n.key));
        for (const n of fresh.slice(0, 3)) await deliver(n);
      } catch {
        // A notification is a nicety: a failure here never disturbs the app.
      }
    }
    const first = setTimeout(() => void tick(), 15_000);
    const timer = setInterval(() => void tick(), EVERY_MS);
    return () => {
      stopped = true;
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [prefs.enabled, session]);
}
