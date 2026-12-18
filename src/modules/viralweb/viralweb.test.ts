import { describe, expect, it } from "vitest";
import { DIMENSIONS, FORMATS, INTENT } from "./content";
import { FORMAT_ART_IDS } from "./FormatArt";
import { REFERENCES, recentReferences, type Reference } from "./references";

const ref = (over: Partial<Reference>): Reference => ({
  format: "pov",
  title: "Vídeo",
  creator: "Criador",
  platform: "YouTube",
  url: "https://www.youtube.com/watch?v=x",
  publishedAt: "2026-10-01",
  checkedAt: "2026-12-18",
  ...over,
});
const at = (iso: string) => Date.parse(iso);

describe("The Viral Web content", () => {
  it("has the eight dimensions, the four intent questions and fifteen formats", () => {
    expect(DIMENSIONS.map((d) => d.id)).toHaveLength(8);
    expect(INTENT).toHaveLength(4);
    expect(FORMATS).toHaveLength(15);
    expect(new Set(FORMATS.map((f) => f.id)).size).toBe(15);
  });

  it("explains every dimension with examples and ways to apply it", () => {
    for (const d of DIMENSIONS) {
      expect(d.explain.length).toBeGreaterThan(40);
      expect(d.examples.length).toBeGreaterThanOrEqual(2);
      expect(d.apply.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("draws every format and links only to dimensions that exist", () => {
    const dims = new Set(DIMENSIONS.map((d) => d.id));
    for (const f of FORMATS) {
      expect(FORMAT_ART_IDS).toContain(f.id);
      expect(f.how.length).toBeGreaterThan(20);
      expect(f.when.length).toBeGreaterThan(0);
      for (const d of f.dims) expect(dims.has(d)).toBe(true);
    }
  });

  it("never promises virality or gives a score", () => {
    const text = JSON.stringify({ DIMENSIONS, FORMATS, INTENT }).toLowerCase();
    for (const banned of ["garante", "garantido", "vai viralizar", "nota de", "pontuação", "score"]) {
      expect(text).not.toContain(banned);
    }
  });
});

describe("real video references", () => {
  it("shows only videos from the last six months, newest first", () => {
    const list = [
      ref({ title: "antigo", publishedAt: "2026-05-01" }),
      ref({ title: "recente", publishedAt: "2026-07-10" }),
      ref({ title: "mais recente", publishedAt: "2026-12-01" }),
      ref({ title: "outro formato", format: "tutoriais", publishedAt: "2026-12-01" }),
      ref({ title: "futuro", publishedAt: "2027-01-05" }),
    ];
    const shown = recentReferences("pov", at("2026-12-18T12:00:00Z"), list).map((r) => r.title);
    expect(shown).toEqual(["mais recente", "recente"]);
  });

  it("drops a video the day after it turns six months old", () => {
    const list = [ref({ publishedAt: "2026-06-18" })];
    expect(recentReferences("pov", at("2026-12-18T20:00:00Z"), list)).toHaveLength(1);
    expect(recentReferences("pov", at("2026-12-19T00:00:01Z"), list)).toHaveLength(0);
  });

  it("keeps every shipped reference complete and on an official platform address", () => {
    const hosts = /^https:\/\/(www\.)?(youtube\.com|youtu\.be|tiktok\.com|instagram\.com)\//;
    for (const r of REFERENCES) {
      expect(FORMATS.map((f) => f.id)).toContain(r.format);
      expect(r.url).toMatch(hosts);
      expect(r.publishedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(r.checkedAt >= r.publishedAt).toBe(true);
    }
  });
});
