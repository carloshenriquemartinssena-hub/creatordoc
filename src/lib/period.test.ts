import { describe, expect, it } from "vitest";
import { addDaysTo, daysBetween, periodContaining, periodLabel, periodLength, previousPeriod, weekday } from "./period";

describe("periods", () => {
  it("finds the week of a day for both week starts", () => {
    // 2026-12-17 is a Thursday.
    expect(weekday("2026-12-17")).toBe(4);
    expect(periodContaining("2026-12-17", "week", 0)).toEqual({ kind: "week", start: "2026-12-13", end: "2026-12-20" });
    expect(periodContaining("2026-12-17", "week", 1)).toEqual({ kind: "week", start: "2026-12-14", end: "2026-12-21" });
    expect(periodContaining("2026-12-13", "week", 0).start).toBe("2026-12-13");
    expect(periodContaining("2026-12-13", "week", 1).start).toBe("2026-12-07");
  });

  it("handles months, year ends and leap years", () => {
    expect(periodContaining("2026-12-31", "month")).toEqual({ kind: "month", start: "2026-12-01", end: "2027-01-01" });
    expect(periodLength(periodContaining("2028-02-10", "month"))).toBe(29);
    expect(previousPeriod(periodContaining("2027-01-05", "month"))).toEqual({
      kind: "month",
      start: "2026-12-01",
      end: "2027-01-01",
    });
    expect(previousPeriod(periodContaining("2027-01-01", "week", 1), 1).start).toBe("2026-12-21");
  });

  it("does day arithmetic without time-zone drift (DST included)", () => {
    expect(addDaysTo("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDaysTo("2026-03-08", 1)).toBe("2026-03-09");
    expect(daysBetween("2026-12-01", "2027-01-01")).toBe(31);
  });

  it("labels periods in Portuguese", () => {
    expect(periodLabel(periodContaining("2026-12-17", "month"))).toBe("dezembro de 2026");
    expect(periodLabel(periodContaining("2026-12-17", "week", 0))).toMatch(/13.*dez.*19.*dez/);
  });
});
