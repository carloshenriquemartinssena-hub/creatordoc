import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import type { Measurements } from "../desflopa/measure";
import { createAutopsy, deleteAutopsy, getAutopsy, listAutopsies, listHits, restoreAutopsy, titleFromFile, updateAutopsy } from "./autopsies";

function measurements(duration: number): Measurements {
  const frames = Array.from({ length: duration * 4 }, (_, i) => ({ t: i / 4, luma: 0.5, center: 0.5, contrast: 0.2, diff: i === 0 ? 0 : 0.005, hist: 0.01 }));
  return { v: 1, duration, width: 1080, height: 1920, step: 0.25, frames, audio: null, audioNote: "sem som", previews: [{ t: 0, src: "data:image/jpeg;base64,AAA" }, { t: 1, src: "data:image/jpeg;base64,BBB" }] };
}

describe("Desflopa: Autópsias", () => {
  it("saves what was measured and typed, keeps the list line in step, and soft deletes", async () => {
    const { session: s } = await testSession();
    const id = await createAutopsy(s, { videoName: "meu_flop.mp4", measurements: measurements(20) });
    let [item] = await listAutopsies(s);
    expect(item!).toMatchObject({ id, title: "meu flop", thumb: "data:image/jpeg;base64,BBB" });
    expect(item!.headline).toContain("gancho lento");

    await updateAutopsy(s, id, {
      platform: "tiktok",
      intention: "ensinar a fazer pão",
      retention: [{ t: 4, pct: 60 }, { t: 20, pct: 30 }],
      metrics: { views: 300, likes: 10, completionPct: 140, sources: { fyp: 20 } },
      hit: { name: "acerto.mp4", measurements: measurements(10), metrics: { views: 9000 }, retention: [] },
      ai: { provider: "openai", model: "m", at: 1, script: "novo", captionLine: "", causes: [{ factor: "cta", title: "CTA fraco", from: null, to: null, evidence: "x", confidence: "alta", fix: "y" }] },
    });
    const a = (await getAutopsy(s, id))!;
    expect(a.platform).toBe("tiktok");
    expect(a.retention[0]!).toEqual({ t: 0, pct: 100 });
    expect(a.metrics).toEqual({ views: 300, likes: 10, completionPct: 100, sources: { fyp: 20 } });
    expect(a.hit?.name).toBe("acerto.mp4");
    expect(a.hit?.measurements?.duration).toBe(10);
    expect(a.ai?.causes[0]?.factor).toBe("cta");
    expect(a.measurements?.audioNote).toBe("sem som");

    const other = await createAutopsy(s, { videoName: "outro.mp4", measurements: measurements(5) });
    expect((await listHits(s, other)).map((h) => h.name)).toEqual(["acerto.mp4"]);
    expect(await listHits(s, id)).toEqual([]);

    await deleteAutopsy(s, id);
    expect(await getAutopsy(s, id)).toBeNull();
    [item] = await listAutopsies(s);
    expect(item!.id).toBe(other);
    await restoreAutopsy(s, id);
    expect((await getAutopsy(s, id))?.title).toBe("meu flop");
  });

  it("titles from file names", () => {
    expect(titleFromFile("VID_2026_final.MP4")).toBe("VID 2026 final");
    expect(titleFromFile(".mp4")).toBe("Autópsia");
  });
});
