import { describe, expect, it } from "vitest";
import type { Diagnosis } from "./diagnose";
import { ideaText, otherFormats } from "./formats";

const base: Diagnosis = { verdict: "video", causes: [], drops: [], hookLoss: null, notEvaluated: [], comparison: [], distributionNotes: [], frames: null, audio: null, numbers: [], partial: false };
const cause = (id: string, factor: Diagnosis["causes"][number]["factor"], confidence: "alta" | "média" | "baixa" = "alta") => ({ id, factor, title: id, confidence, evidence: [], why: "", fix: "", at: null, source: "objective" as const, score: 1 });

describe("another format for the same idea", () => {
  it("puts the result first when the opening lost people, with the creator's idea in the lines", () => {
    const d = { ...base, causes: [cause("hook.slow", "hook")], hookLoss: 52 };
    const f = otherFormats({ d, duration: 25, platform: "tiktok", metrics: {}, intention: "Ensinar a fazer pão sem sova.", title: "x" });
    expect(f).toHaveLength(3);
    expect(f[0]!.id).toBe("result-first");
    expect(f[0]!.why).toContain("52%");
    expect(f[0]!.hooks[1]).toBe("Esse é o resultado. Agora vou te mostrar como fazer pão sem sova.");
    expect(f[0]!.tips.length).toBeGreaterThanOrEqual(3);
  });

  it("suggests a short version when most people leave a long video early", () => {
    const f = otherFormats({ d: base, duration: 45, platform: "instagram", metrics: { avgWatchSeconds: 9 }, intention: "", title: "Meu treino.mp4" });
    expect(f[0]!.id).toBe("short-cut");
    expect(f[0]!.why).toContain("20%");
    expect(f[0]!.hooks[0]).toBe("Em 10 segundos: meu treino.");
  });

  it("points to conversation, not a remake, when the video was fine", () => {
    const f = otherFormats({ d: { ...base, verdict: "distribution" }, duration: 20, platform: "tiktok", metrics: { views: 1000, likes: 10 }, intention: "x", title: "" });
    expect(f[0]!.id).toBe("reply");
  });

  it("moves away from sound when the sound was the problem", () => {
    const d = { ...base, causes: [cause("audio.quiet", "audio"), cause("speech.fast", "speech", "média")] };
    expect(otherFormats({ d, duration: 20, platform: "instagram", metrics: {}, intention: "x", title: "" })[0]!.id).toBe("carousel");
  });

  it("writes the idea so it fits after 'como'", () => {
    expect(ideaText("", "")).toBe("fazer isso");
    expect(ideaText("Mostrar como limpar o tênis!", "")).toBe("limpar o tênis");
  });
});
