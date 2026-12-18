import { describe, expect, it } from "vitest";
import { measurePixels, runCover, type CoverInput } from "./cover";
import { HOOK_WORDS, runHook } from "./hook";
import { cutAtWord, qualityRules, runQuality } from "./quality";
import { hashtags, utf8Bytes } from "./text";
import type { PreflightInputs } from "./types";

const base: PreflightInputs = {
  subjectType: "content",
  platform: "youtube",
  format: "video",
  title: "Pão de fermentação natural sem segredo",
  description: "Panificação caseira: passo a passo do levain até o forno.",
  script: "",
  durationSeconds: null,
  profile: { mainNiche: "Culinária caseira", secondaryNiches: ["Panificação"], audience: "", avoidTopics: [], language: "pt-BR" },
};
const rules = (i: Partial<PreflightInputs>) => runQuality({ ...base, ...i }).findings.map((f) => f.rule);

describe("text helpers", () => {
  it("finds hashtags and counts bytes like YouTube", () => {
    expect(hashtags("Bolo #receita #Bolo_de_cenoura e#não email@x.com #1")).toEqual(["#receita", "#Bolo_de_cenoura", "#1"]);
    expect(utf8Bytes("pão")).toBe(4);
  });
});

describe("Publication Quality Lab", () => {
  it("passes a clean YouTube video and lists what was not evaluated", () => {
    const r = runQuality(base);
    expect(r.findings).toEqual([]);
    expect(r.criteria.find((c) => c.rule === "script.duration")).toMatchObject({ status: "not_evaluated" });
    expect(r.limitations.join(" ")).toMatch(/Duração não informada/);
  });

  it("flags YouTube limits as objective issues with evidence and a suggestion", () => {
    const long = "a".repeat(101);
    const r = runQuality({ ...base, title: long });
    const f = r.findings.find((x) => x.rule === "yt.title.max")!;
    expect(f).toMatchObject({ kind: "objective", field: "title" });
    expect(f.evidence).toMatch(/101/);
    expect(f.suggestion).toHaveLength(100);
    expect(rules({ title: "Antes <depois>" })).toContain("yt.title.angle");
    expect(rules({ description: "é".repeat(2501) })).toContain("yt.description.bytes");
    expect(rules({ description: "é".repeat(2500) })).not.toContain("yt.description.bytes");
  });

  it("suggests a shorter title that ends on a whole word", () => {
    const title = "PÃO DE FERMENTAÇÃO NATURAL: O GUIA DEFINITIVO PARA QUEM NUNCA FEZ LEVAIN EM CASA E QUER ACERTAR DE PRIMEIRA";
    const cut = cutAtWord(title, 100);
    expect(cut).toBe("PÃO DE FERMENTAÇÃO NATURAL: O GUIA DEFINITIVO PARA QUEM NUNCA FEZ LEVAIN EM CASA E QUER ACERTAR");
    expect(cutAtWord("Receita: parte um", 9)).toBe("Receita");
    expect(cutAtWord("um " + "b".repeat(20), 10)).toBe("um bbbbbbb");
    expect(cutAtWord("curto", 10)).toBe("curto");
  });

  it("knows Instagram's 5 hashtags and offers a caption that keeps the first five", () => {
    const caption = "Receita fácil #a #b #c #d #e #f #g";
    const f = runQuality({ ...base, platform: "instagram", format: "reel", description: caption }).findings.find((x) => x.rule === "ig.hashtags.max")!;
    expect(f.kind).toBe("objective");
    expect(f.suggestion).toBe("Receita fácil #a #b #c #d #e");
  });

  it("treats TikTok's disputed caption limit as an opportunity below 4000", () => {
    const f = (n: number) => runQuality({ ...base, platform: "tiktok", description: "x".repeat(n) }).findings.find((x) => x.rule === "tt.caption.max");
    expect(f(2000)).toBeUndefined();
    expect(f(3000)?.kind).toBe("opportunity");
    expect(f(4001)?.kind).toBe("objective");
  });

  it("checks Shorts length only when the duration is known", () => {
    expect(rules({ format: "short", durationSeconds: 200 })).toContain("yt.short.duration");
    expect(rules({ format: "short", durationSeconds: 180 })).not.toContain("yt.short.duration");
    const r = runQuality({ ...base, format: "short" });
    expect(r.criteria.find((c) => c.rule === "yt.short.duration")?.status).toBe("not_evaluated");
  });

  it("compares the script with the planned duration", () => {
    const script = "palavra ".repeat(300); // ~2 min of speech
    expect(rules({ script, durationSeconds: 60 })).toContain("script.duration");
    expect(rules({ script, durationSeconds: 120 })).not.toContain("script.duration");
  });

  it("uses the creator profile: avoided topics are objective, a missing niche is only subjective", () => {
    const r = runQuality({ ...base, script: "Hoje falo de política e de pão.", profile: { ...base.profile, avoidTopics: ["política"] } });
    const f = r.findings.find((x) => x.rule === "profile.avoid")!;
    expect(f.kind).toBe("objective");
    expect(f.evidence).toMatch(/roteiro/);
    // Whole words only: "sal" is not found inside "salada".
    expect(rules({ title: "Salada de verão", profile: { ...base.profile, avoidTopics: ["sal"] } })).not.toContain("profile.avoid");
    const niche = runQuality({ ...base, title: "Meu dia", description: "" }).findings.find((x) => x.rule === "profile.niche");
    expect(niche?.kind).toBe("subjective");
    expect(rules({ title: "Panificação para iniciantes", description: "" })).not.toContain("profile.niche");
  });

  it("evaluates only the rules of the chosen platform", () => {
    expect(qualityRules("youtube").map((r) => r.id)).toContain("yt.title.max");
    expect(qualityRules("instagram").map((r) => r.id)).not.toContain("yt.title.max");
  });
});

describe("Hook & Retention Studio", () => {
  it("does not evaluate without a script and says so", () => {
    const r = runHook(base);
    expect(r.findings).toEqual([]);
    expect(r.criteria.every((c) => c.status === "not_evaluated")).toBe(true);
    expect(r.limitations.join(" ")).toMatch(/Sem roteiro/);
    expect(r.limitations.join(" ")).toMatch(/Não prevê retenção/);
  });

  it("points at a greeting, an early call to subscribe and a late topic", () => {
    const filler = "hoje vamos conversar bastante sobre várias coisas da cozinha ".repeat(5);
    const script = `Fala galera, tudo bem? Se inscreve no canal. ${filler} Agora o pão de fermentação natural.`;
    const ids = runHook({ ...base, script }).findings.map((f) => f.rule);
    expect(ids).toEqual(expect.arrayContaining(["hook.opening", "hook.cta", "hook.topic"]));
  });

  it("accepts an opening that goes straight to the subject", () => {
    const script = "Este pão de fermentação natural ficou pronto em uma noite. Vou mostrar o segredo.";
    const r = runHook({ ...base, script });
    expect(r.findings.map((f) => f.rule)).toEqual([]);
    expect(r.criteria.find((c) => c.rule === "hook.opening")?.status).toBe("pass");
    expect(r.opening.split(/\s+/).length).toBeLessThanOrEqual(HOOK_WORDS);
  });

  it("finds long blocks and repeated sentences", () => {
    const block = "massa ".repeat(200);
    const s1 = "A fermentação natural deixa o pão mais leve e saboroso.";
    const script = `Pão de fermentação natural.\n${block}\n${s1} ${s1}`;
    const ids = runHook({ ...base, script }).findings.map((f) => f.rule);
    expect(ids).toEqual(expect.arrayContaining(["structure.blocks", "structure.repeats"]));
  });
});

describe("Thumbnail & Cover Inspector", () => {
  const flat = (w: number, h: number, v: number) => {
    const d = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < d.length; i += 4) d.set([v, v, v, 255], i);
    return d;
  };
  it("measures a flat grey image as low contrast with no edges", () => {
    const m = measurePixels(flat(20, 10, 128), 20, 10);
    expect(m.contrast).toBe(0);
    expect(m.edges).toBe(0);
    expect(m.luma).toBeCloseTo(0.502, 2);
  });

  it("measures a checkerboard as high contrast and busy", () => {
    const w = 20;
    const h = 20;
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set((Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? [255, 255, 255, 255] : [0, 0, 0, 255], (y * w + x) * 4);
    const m = measurePixels(d, w, h);
    expect(m.contrast).toBeGreaterThan(0.4);
    expect(m.edges).toBeGreaterThan(0.3);
  });

  it("checks ratio, size and contrast against the platform, without predicting clicks", () => {
    const cover: CoverInput = { id: "1", label: "Versão A", width: 600, height: 600, bytes: 3_000_000, metrics: { luma: 0.1, contrast: 0.05, range: 0.1, edges: 0.3, colorfulness: 0 } };
    const r = runCover([cover], "youtube", "video");
    const ids = r.findings.map((f) => f.rule);
    expect(ids).toEqual(expect.arrayContaining(["cover.ratio", "cover.size", "cover.bytes", "cover.contrast", "cover.brightness", "cover.busy"]));
    expect(r.findings.find((f) => f.rule === "cover.size")?.kind).toBe("objective");
    expect(r.limitations.join(" ")).toMatch(/não prevê cliques|Nada aqui prevê cliques/);
    const vertical = runCover([{ ...cover, width: 1080, height: 1920, metrics: { luma: 0.5, contrast: 0.3, range: 0.7, edges: 0.1, colorfulness: 0.2 } }], "instagram", "reel");
    expect(vertical.findings).toEqual([]);
  });

  it("names the version in each finding when comparing", () => {
    const a: CoverInput = { id: "1", label: "Versão A", width: 1280, height: 720, bytes: 100, metrics: { luma: 0.5, contrast: 0.05, range: 0.1, edges: 0.1, colorfulness: 0 } };
    const b: CoverInput = { ...a, id: "2", label: "Versão B" };
    expect(runCover([a, b], "youtube", "video").findings.map((f) => f.title)).toEqual(["Versão A: Pouco contraste", "Versão B: Pouco contraste"]);
  });
});
