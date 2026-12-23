import { describe, expect, it } from "vitest";
import { applicationMonth, buildApplication, discordMessage, monthlyItems, monthScore, parseFeed } from "./community";
import type { MonthRecap } from "./repos/recap";

const recap: MonthRecap = { month: "2026-12", daysInMonth: 31, activeDays: [1, 2, 3, 10], published: 3, ideas: 5, minutes: 150, preflightRuns: 2, bestStreak: 3, strongestWeekday: 2, ongoing: false };

describe("Comunidade: feed", () => {
  it("keeps only valid creators, handles, photos and store ids", () => {
    const f = parseFeed(
      JSON.stringify({
        updatedAt: 5,
        community: {
          month: "2026-12",
          creators: [
            { name: "Ana", photo: "data:image/jpeg;base64,AAA", handles: { youtube: "@ana.cozinha", tiktok: "bad handle!" }, niche: "Culinária", reason: "30 dias seguidos" },
            { name: "", photo: "x" },
            { name: "Bia", photo: "https://evil/x.png" },
          ],
        },
        store: { pool: ["hook-lab", "nao-existe", "hook-lab"] },
      }),
    );
    expect(f.community?.creators).toEqual([
      { name: "Ana", photo: "data:image/jpeg;base64,AAA", handles: { youtube: "ana.cozinha" }, niche: "Culinária", reason: "30 dias seguidos" },
      { name: "Bia", photo: "", handles: {}, niche: "", reason: "" },
    ]);
    expect(f.storePool).toEqual(["hook-lab"]);
    expect(f.updatedAt).toBe(5);
  });
  it("reads garbage as empty", () => {
    expect(parseFeed("not json")).toEqual({ community: null, storePool: [], updatedAt: 0 });
    expect(parseFeed('{"community":{"month":"dez","creators":[{"name":"A"}]}}').community).toBeNull();
  });
});

describe("Loja: vitrine do mês", () => {
  it("draws the same 5 distinct items for everyone in a month, from varied categories", () => {
    const a = monthlyItems("2026-12");
    expect(a).toHaveLength(5);
    expect(new Set(a.map((i) => i.id)).size).toBe(5);
    expect(new Set(a.map((i) => i.category)).size).toBe(5);
    expect(monthlyItems("2026-12").map((i) => i.id)).toEqual(a.map((i) => i.id));
    expect(monthlyItems("2027-01").map((i) => i.id)).not.toEqual(a.map((i) => i.id));
    // Matches the admin page (site/admin.html uses the same algorithm).
    expect(a.map((i) => i.id)).toMatchSnapshot();
  });
  it("draws only from the owner's pool", () => {
    const pool = ["hook-lab", "script-90s", "thumb-studio", "calendar-30", "media-kit", "focus-timer", "bio-link"];
    const a = monthlyItems("2027-02", pool);
    expect(a).toHaveLength(5);
    for (const i of a) expect(pool).toContain(i.id);
    expect(monthlyItems("2027-02", ["hook-lab", "script-90s"]).map((i) => i.id).sort()).toEqual(["hook-lab", "script-90s"]);
  });
});

describe("Candidatura", () => {
  it("opens from the 1st to the 10th for the past month", () => {
    expect(applicationMonth("2027-01-01")).toBe("2026-12");
    expect(applicationMonth("2027-03-10")).toBe("2027-02");
    expect(applicationMonth("2026-12-23")).toBeNull();
  });
  it("scores the month and builds a Discord message with the data the admin page reads", () => {
    expect(monthScore(recap)).toBe(3 * 10 + 4 * 4 + 3 * 3 + 2 * 2 + 2 * 2 + 5);
    const a = buildApplication(recap, { displayName: "Ana", handles: { youtube: "ana" }, mainNiche: "Culinária" }, "0193abcdef");
    expect(a).toMatchObject({ month: "2026-12", score: 68, hours: 2.5, activeDays: 4, device: "0193abcd" });
    const msg = JSON.parse(discordMessage(a, true));
    expect(msg.embeds[0].thumbnail.url).toBe("attachment://avatar.jpg");
    expect(msg.allowed_mentions).toEqual({ parse: [] });
    const data = JSON.parse(msg.content.replace("```imunixx\n", "").replace("\n```", ""));
    expect(data).toEqual(a);
  });
});
