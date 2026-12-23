import { describe, expect, it } from "vitest";
import { priceLabel, STORE_CATEGORIES, STORE_ITEMS, STORE_MAX_CENTS, STORE_MIN_CENTS } from "./store";

describe("Store showcase", () => {
  it("has 50 to 100 items, each complete and in a known category", () => {
    expect(STORE_ITEMS.length).toBeGreaterThanOrEqual(50);
    expect(STORE_ITEMS.length).toBeLessThanOrEqual(100);
    const cats = new Set(STORE_CATEGORIES.map((c) => c.id));
    for (const i of STORE_ITEMS) {
      expect(cats.has(i.category)).toBe(true);
      expect(i.title.length).toBeGreaterThan(3);
      expect(i.description.length).toBeGreaterThan(30);
      expect(i.idealFor.length).toBeGreaterThan(5);
    }
  });

  it("never repeats an id, a title or a price, and keeps prices in range", () => {
    const uniq = (xs: unknown[]) => new Set(xs).size === xs.length;
    expect(uniq(STORE_ITEMS.map((i) => i.id))).toBe(true);
    expect(uniq(STORE_ITEMS.map((i) => i.title))).toBe(true);
    expect(uniq(STORE_ITEMS.map((i) => i.priceCents))).toBe(true);
    for (const i of STORE_ITEMS) {
      expect(i.priceCents).toBeGreaterThanOrEqual(STORE_MIN_CENTS);
      expect(i.priceCents).toBeLessThanOrEqual(STORE_MAX_CENTS);
    }
  });

  it("writes prices in reais", () => {
    expect(priceLabel(299).replace(/\s/g, " ")).toBe("R$ 2,99");
  });
});
