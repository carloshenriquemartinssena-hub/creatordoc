import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TOUR_STEPS, placeCard, tour } from "./tour";

const view = { width: 1280, height: 800 };
const card = { width: 320, height: 180 };

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.tsx$/.test(n) ? [readFileSync(p, "utf8")] : [];
  });
}

describe("tour steps", () => {
  it("points only at elements the app really marks with data-tour", () => {
    const code = sources("src").join("\n");
    const marked = new Set<string>();
    for (const m of code.matchAll(/data-tour="([^"]+)"/g)) marked.add(m[1]!);
    // Sidebar items are marked as nav-<module id>.
    for (const m of code.matchAll(/data-tour=\{`nav-\$\{m\.id\}`\}/g)) marked.add(m[0]);
    for (const s of TOUR_STEPS) {
      const ok = s.target.startsWith("nav-") ? marked.has("data-tour={`nav-${m.id}`}") : marked.has(s.target);
      expect(ok, s.target).toBe(true);
    }
  });

  it("is short and says something in every step", () => {
    expect(TOUR_STEPS.length).toBeLessThanOrEqual(8);
    for (const s of TOUR_STEPS) {
      expect(s.title.length).toBeGreaterThan(3);
      expect(s.body.length).toBeGreaterThan(40);
    }
  });
});

describe("card placement", () => {
  it("goes beside a sidebar item", () => {
    const p = placeCard({ left: 12, top: 300, width: 208, height: 30 }, card, view);
    expect(p.left).toBe(12 + 208 + 14);
  });

  it("goes below a header button and stays inside the window", () => {
    const p = placeCard({ left: 1100, top: 10, width: 140, height: 30 }, card, view);
    expect(p.top).toBe(10 + 30 + 14);
    expect(p.left + card.width).toBeLessThanOrEqual(view.width - 12);
  });

  it("goes above when there is no room below", () => {
    const p = placeCard({ left: 900, top: 700, width: 140, height: 30 }, card, view);
    expect(p.top).toBe(700 - 14 - card.height);
  });

  it("waits in the corner when the target is not on screen", () => {
    const p = placeCard(null, card, view);
    expect(p.left).toBeGreaterThan(view.width / 2);
    expect(p.top + card.height).toBeLessThanOrEqual(view.height - 12);
  });
});

describe("tour state", () => {
  it("never leaves the list of steps", () => {
    tour.start(99);
    expect(tour.current()).toBe(TOUR_STEPS.length - 1);
    tour.go(-5);
    expect(tour.current()).toBe(0);
    tour.stop();
    tour.go(2);
    expect(tour.current()).toBeNull();
  });
});
