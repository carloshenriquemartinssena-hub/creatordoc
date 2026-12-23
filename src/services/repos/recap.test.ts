import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { createIdea } from "./ideas";
import { logWorkSession } from "./productivity";
import { daysIn, defaultRecapMonth, longestRun, monthRecap, previousMonth, recapHeadline } from "./recap";

describe("Meu mês no IMUNIXX", () => {
  it("works out months and runs", () => {
    expect(previousMonth("2027-01")).toBe("2026-12");
    expect(previousMonth("2026-12")).toBe("2026-11");
    expect(daysIn("2026-02")).toBe(28);
    expect(daysIn("2028-02")).toBe(29);
    expect(longestRun([1, 2, 3, 5, 6, 9])).toBe(3);
    expect(longestRun([])).toBe(0);
    expect(defaultRecapMonth("2027-01-02")).toBe("2026-12");
    expect(defaultRecapMonth("2026-12-23")).toBe("2026-12");
  });

  it("counts only this month's real activity", async () => {
    const t = await testSession(new Date(2026, 11, 14, 10, 0).getTime());
    await createIdea(t.session, { title: "Ideia 1" });
    t.clock.advance(86_400_000);
    await createIdea(t.session, { title: "Ideia 2" });
    await logWorkSession(t.session, { kind: "recording", minutes: 90, date: "2026-12-15" });
    t.clock.advance(86_400_000);
    await logWorkSession(t.session, { kind: "editing", minutes: 30, date: "2026-12-16" });
    await logWorkSession(t.session, { kind: "editing", minutes: 45, date: "2026-11-30" });
    const r = await monthRecap(t.session, "2026-12");
    expect(r).toMatchObject({ month: "2026-12", daysInMonth: 31, ideas: 2, minutes: 120, published: 0, bestStreak: 3, ongoing: true });
    expect(r.activeDays).toEqual([14, 15, 16]);
    expect(r.strongestWeekday).toBe(2); // 15/12/2026, a Tuesday: an idea and a session
    expect(recapHeadline(r)).toBe("3 dias construindo o próximo passo.");
    const nov = await monthRecap(t.session, "2026-11");
    expect(nov).toMatchObject({ minutes: 45, ongoing: false, activeDays: [30] });
  });

  it("has a kind line for an empty month", async () => {
    const t = await testSession();
    const r = await monthRecap(t.session, "2026-10");
    expect(r.activeDays).toEqual([]);
    expect(r.strongestWeekday).toBeNull();
    expect(recapHeadline(r)).toBe("Um mês para recomeçar com tudo.");
  });
});
