import { describe, expect, it } from "vitest";
import type { ContentItem } from "./repos/content";
import { DEFAULT_NOTIFICATION_PREFS, computeNotices, type NoticeInput } from "./notifications";

const NOW = Date.UTC(2026, 11, 18, 15, 0); // 12:00 in São Paulo
const item = (over: Partial<ContentItem>): ContentItem =>
  ({ id: "c1", title: "Vlog", stage: "editing", status: "in_production", schedule: null, scheduledAt: null, due: null, ...over }) as ContentItem;
const base = (over: Partial<NoticeInput>): NoticeInput => ({
  now: NOW,
  today: "2026-12-18",
  minuteOfDay: 12 * 60,
  items: [],
  prefs: DEFAULT_NOTIFICATION_PREFS,
  ...over,
});

describe("local notifications", () => {
  it("warns before a timed publication, once per planned time", () => {
    const soon = item({ schedule: { date: "2026-12-18", minutes: 12 * 60 + 40 }, scheduledAt: NOW + 40 * 60_000 });
    const later = item({ id: "c2", schedule: { date: "2026-12-18", minutes: 20 * 60 }, scheduledAt: NOW + 8 * 3_600_000 });
    const n = computeNotices(base({ items: [soon, later] }));
    expect(n).toEqual([{ key: `upcoming:c1:${NOW + 40 * 60_000}`, title: "Publicação em 40 min", body: "Vlog" }]);
  });

  it("reminds an all-day publication on its morning", () => {
    const allDay = item({ schedule: { date: "2026-12-18", minutes: null }, scheduledAt: NOW - 3_600_000 });
    expect(computeNotices(base({ items: [allDay], minuteOfDay: 8 * 60 }))).toEqual([]);
    expect(computeNotices(base({ items: [allDay] }))[0]!.key).toBe("today:c1:2026-12-18");
  });

  it("groups everything late into one notice a day", () => {
    const items = [
      item({ id: "a", title: "A", due: "2026-12-17" }),
      item({ id: "b", title: "B", schedule: { date: "2026-12-18", minutes: 600 }, scheduledAt: NOW - 3_600_000 }),
      item({ id: "c", title: "C", due: "2026-12-10", stage: "published" }),
      item({ id: "d", title: "D", due: "2026-12-10", status: "cancelled" }),
    ];
    const n = computeNotices(base({ items }));
    expect(n).toEqual([{ key: "late:2026-12-18", title: "2 conteúdos atrasados", body: "A · B" }]);
  });

  it("asks for a backup only when the last one is old and there is something to protect", () => {
    const items = [item({})];
    expect(computeNotices(base({ items, lastBackupAt: NOW - 2 * 86_400_000 }))).toEqual([]);
    expect(computeNotices(base({ items, lastBackupAt: NOW - 8 * 86_400_000 }))[0]!.key).toBe("backup:2026-12-18");
    expect(computeNotices(base({ items: [], lastBackupAt: null }))).toEqual([]);
    // Unknown (browser preview): no backup notice at all.
    expect(computeNotices(base({ items }))).toEqual([]);
  });

  it("announces a new version once", () => {
    expect(computeNotices(base({ updateVersion: "0.5.0" }))[0]!.key).toBe("update:0.5.0");
  });

  it("respects every switch", () => {
    const items = [item({ due: "2026-12-01" })];
    expect(computeNotices(base({ items, prefs: { ...DEFAULT_NOTIFICATION_PREFS, enabled: false } }))).toEqual([]);
    expect(computeNotices(base({ items, prefs: { ...DEFAULT_NOTIFICATION_PREFS, late: false } }))).toEqual([]);
    expect(computeNotices(base({ updateVersion: "1.0.0", prefs: { ...DEFAULT_NOTIFICATION_PREFS, updates: false } }))).toEqual([]);
  });

  it("suggests one idea a day, after 9h, and can be turned off", () => {
    const idea = "3 erros comuns de quem está começando em culinária";
    expect(computeNotices(base({ dailyIdea: idea }))).toEqual([
      { key: "idea:2026-12-18", title: "Ideia de conteúdo para hoje", body: `${idea} · Mais ideias em Ideias sem fim.` },
    ]);
    expect(computeNotices(base({ dailyIdea: idea, minuteOfDay: 8 * 60 }))).toEqual([]);
    expect(computeNotices(base({ dailyIdea: null }))).toEqual([]);
    expect(computeNotices(base({ dailyIdea: idea, prefs: { ...DEFAULT_NOTIFICATION_PREFS, ideas: false } }))).toEqual([]);
    // Prefs saved before this switch existed: on.
    const { ideas: _omit, ...older } = DEFAULT_NOTIFICATION_PREFS;
    expect(computeNotices(base({ dailyIdea: idea, prefs: older }))).toHaveLength(1);
  });
});
