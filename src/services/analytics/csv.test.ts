import { describe, expect, it } from "vitest";
import { dateOrder, parseCsv, parseDay, parseNumber } from "./csv";

describe("report files", () => {
  it("reads commas, semicolons, quotes, line breaks inside quotes and a BOM", () => {
    expect(parseCsv('\uFEFFa,b,c\r\n1,"dois, três",3\n\n')).toEqual([["a", "b", "c"], ["1", "dois, três", "3"]]);
    expect(parseCsv('Título;Visualizações\n"Pão ""rústico""\nparte 2";1.234')).toEqual([["Título", "Visualizações"], ['Pão "rústico"\nparte 2', "1.234"]]);
    expect(parseCsv("Date\tViews\nDecember 1\t10")).toEqual([["Date", "Views"], ["December 1", "10"]]);
  });

  it("reads numbers the way each language writes them", () => {
    expect(parseNumber("1.234")).toBe(1234);
    expect(parseNumber("1,234")).toBe(1234);
    expect(parseNumber("1.234.567")).toBe(1234567);
    expect(parseNumber("1.234,5")).toBe(1234.5);
    expect(parseNumber("1,234.5")).toBe(1234.5);
    expect(parseNumber("12,5")).toBe(12.5);
    expect(parseNumber("0.123")).toBe(0.123);
    expect(parseNumber("3 456")).toBe(3456);
    expect(parseNumber("4.5%")).toBe(4.5);
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("—")).toBeNull();
    expect(parseNumber("Lifetime")).toBeNull();
  });

  it("reads days in Portuguese and English, day first when it is ambiguous", () => {
    const today = "2026-12-19";
    expect(parseDay("2026-12-01", today)).toBe("2026-12-01");
    expect(parseDay("2026-12-01T10:00:00Z", today)).toBe("2026-12-01");
    expect(parseDay("01/12/2026", today)).toBe("2026-12-01");
    expect(parseDay("12/31/2026", today)).toBe("2026-12-31");
    expect(parseDay("Dec 1, 2026", today)).toBe("2026-12-01");
    expect(parseDay("1 de dez. de 2026", today)).toBe("2026-12-01");
    expect(parseDay("12/01/2026 10:30", today)).toBe("2026-01-12");
    expect(parseDay("December 1", today)).toBe("2026-12-01");
    expect(parseDay("December 25", today)).toBe("2025-12-25");
    expect(parseDay("Lifetime", today)).toBeNull();
    expect(parseDay("31/02/2026", today)).toBeNull();
    expect(parseDay("12/10/2026", today, "mdy")).toBe("2026-12-10");
    expect(dateOrder(["12/10/2026 18:00", "12/14/2026 09:00"])).toBe("mdy");
    expect(dateOrder(["12/10/2026", "25/10/2026"])).toBe("dmy");
    expect(dateOrder(["12/10/2026"])).toBe("dmy");
  });
});
