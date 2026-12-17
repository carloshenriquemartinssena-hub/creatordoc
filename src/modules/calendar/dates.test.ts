import { describe, expect, it } from "vitest";
import { periodLabel, shiftMonth, startOfWeek, step, visibleRange, weekdayLabels } from "./dates";

describe("calendar dates", () => {
  it("builds whole-week month grids for either week start", () => {
    // December 2026 starts on a Tuesday and ends on a Thursday.
    const sun = visibleRange("month", "2026-12-17", 0);
    expect(sun.from).toBe("2026-11-29");
    expect(sun.to).toBe("2027-01-02");
    expect(sun.days).toHaveLength(35);
    const mon = visibleRange("month", "2026-12-17", 1);
    expect(mon.from).toBe("2026-11-30");
    expect(mon.to).toBe("2027-01-03");
    // A month that needs six weeks: August 2026 (starts Saturday).
    expect(visibleRange("month", "2026-08-10", 0).days).toHaveLength(42);
  });

  it("steps through periods without day overflow", () => {
    expect(shiftMonth("2027-01-31", 1)).toBe("2027-02-01");
    expect(step("week", "2026-12-17", 1)).toBe("2026-12-24");
    expect(step("day", "2026-12-31", 1)).toBe("2027-01-01");
    expect(startOfWeek("2026-12-17", 1)).toBe("2026-12-14");
    expect(startOfWeek("2026-12-13", 1)).toBe("2026-12-07");
  });

  it("labels periods in Portuguese", () => {
    expect(periodLabel("month", "2026-12-17", 0)).toBe("Dezembro de 2026");
    expect(periodLabel("week", "2026-12-30", 0)).toMatch(/^27 de dez.* – 2 de jan.* de 2027$/);
    expect(weekdayLabels(1)[0]).toMatch(/^seg/);
    expect(weekdayLabels(0)[0]).toMatch(/^dom/);
  });

  it("keeps DST-transition days whole", () => {
    // 2026-10-18 is not a DST change in Brazil anymore, but the grid must be
    // built from calendar days, never from 24h multiples.
    const r = visibleRange("week", "2026-10-18", 0);
    expect(r.days).toEqual(["2026-10-18", "2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23", "2026-10-24"]);
  });
});
