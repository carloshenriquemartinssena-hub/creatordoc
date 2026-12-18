import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { createContent, deleteContent, moveContent, setPublishedDate } from "./content";
import {
  addResult,
  cancelExperiment,
  concludeExperiment,
  createExperiment,
  deleteExperiment,
  experimentsFor,
  getExperiment,
  headline,
  listExperiments,
  readExperiment,
  removeResult,
  reopenExperiment,
  reopenPlanning,
  restoreExperiment,
  startExperiment,
  updateExperiment,
} from "./experiments";

describe("Creator Experiments", () => {
  it("plans a test, freezes its design when it starts and keeps the verdict with the creator", async () => {
    const { session: s, clock } = await testSession();
    clock.set(new Date(2026, 11, 1, 10, 0));
    const a = await createContent(s, { title: "Pão com gancho de pergunta" });
    const b = await createContent(s, { title: "Pão com gancho de resultado" });
    const id = await createExperiment(s, {
      title: "Gancho: pergunta ou resultado",
      variable: "hook",
      hypothesis: "Mostrar o pão pronto nos 3 primeiros segundos segura mais gente",
      metrics: ["Retenção média (%)", "retenção média (%)", "Visualizações"],
      controlContentId: a,
      variantContentId: b,
      windowDays: 7,
    });
    let e = (await getExperiment(s, id))!;
    expect(e.metrics).toEqual(["Retenção média (%)", "Visualizações"]);
    expect(e.control?.title).toBe("Pão com gancho de pergunta");
    await expect(updateExperiment(s, id, { variantContentId: a })).rejects.toThrow(/diferentes/);
    await expect(addResult(s, id, { arm: "control", metric: "Visualizações", value: 10, observedOn: "2026-12-01" })).rejects.toThrow(/andamento/);

    await startExperiment(s, id);
    await expect(updateExperiment(s, id, { metrics: ["Curtidas"] })).rejects.toThrow(/decididos/);
    await updateExperiment(s, id, { context: "Feriado no meio da semana" }); // context stays editable
    await expect(addResult(s, id, { arm: "control", metric: "Curtidas", value: 1, observedOn: "2026-12-01" })).rejects.toThrow(/não foi escolhida/);
    await expect(addResult(s, id, { arm: "control", metric: "Visualizações", value: 1, observedOn: "2026-12-30" })).rejects.toThrow(/futuro/);

    await addResult(s, id, { arm: "control", metric: "retenção média (%)", value: 40, observedOn: "2026-12-01" });
    e = (await getExperiment(s, id))!;
    let r = readExperiment(e, "2026-12-03");
    expect(r.notes.map((n) => n.kind)).toEqual(["window_open", "missing", "missing", "single_pair"]);
    expect(r.metrics[0]!.relative).toBeNull(); // never estimated
    await expect(reopenPlanning(s, id)).rejects.toThrow(/resultados/);

    clock.set(new Date(2026, 11, 9, 10, 0));
    await addResult(s, id, { arm: "variant", metric: "Retenção média (%)", value: 52, observedOn: "2026-12-09" });
    await addResult(s, id, { arm: "control", metric: "Visualizações", value: 1000, observedOn: "2026-12-09" });
    const wrong = await addResult(s, id, { arm: "variant", metric: "Visualizações", value: 99999, observedOn: "2026-12-09" });
    await removeResult(s, wrong);
    await addResult(s, id, { arm: "variant", metric: "Visualizações", value: 1050, observedOn: "2026-12-09" });
    e = (await getExperiment(s, id))!;
    r = readExperiment(e, "2026-12-09");
    expect(r.attributable).toBe(true);
    expect(r.metrics[0]!.relative).toBeCloseTo(0.3);
    expect(r.notes.map((n) => n.kind)).toEqual(["small", "single_pair"]); // views +5%
    expect(headline(r)).toBe("Retenção média (%): 40 → 52 (+12 p.p.)");

    await concludeExperiment(s, id, "supported", "Mostrar o resultado primeiro reteve mais; repetir com outra receita.");
    e = (await getExperiment(s, id))!;
    expect(e).toMatchObject({ status: "concluded", verdict: "supported" });
    await reopenExperiment(s, id);
    expect((await getExperiment(s, id))!).toMatchObject({ status: "running", verdict: null });

    expect(await experimentsFor(s, b)).toEqual([{ id, title: "Gancho: pergunta ou resultado", arm: "variant", status: "running" }]);
  });

  it("refuses attribution when more than one thing changed and compares like with like", async () => {
    const { session: s, clock } = await testSession();
    clock.set(new Date(2026, 11, 1, 10, 0));
    const a = await createContent(s, { title: "A" });
    const b = await createContent(s, { title: "B" });
    await moveContent(s, a, { stage: "published" });
    await moveContent(s, b, { stage: "published" });
    await setPublishedDate(s, a, "2026-11-20");
    await setPublishedDate(s, b, "2026-12-01");
    const id = await createExperiment(s, {
      title: "Capa nova",
      variable: "thumbnail",
      otherChanges: ["title", "thumbnail"],
      metrics: ["CTR da capa (%)"],
      controlContentId: a,
      variantContentId: b,
      windowDays: 1,
    });
    await startExperiment(s, id, "2026-11-20");
    await addResult(s, id, { arm: "control", metric: "CTR da capa (%)", value: 4, observedOn: "2026-12-01" });
    await addResult(s, id, { arm: "variant", metric: "CTR da capa (%)", value: 6, observedOn: "2026-12-01" });
    const e = (await getExperiment(s, id))!;
    expect(e.otherChanges).toEqual(["title"]); // the main variable is not "another" change
    const r = readExperiment(e, "2026-12-01");
    expect(r.attributable).toBe(false);
    expect(r.notes.map((n) => n.kind)).toEqual(["confounded", "age_mismatch", "single_pair"]);
    expect(r.notes[1]!.text).toContain("11 dias");
  });

  it("keeps deleted things recoverable", async () => {
    const { session: s } = await testSession();
    const a = await createContent(s, { title: "A" });
    const id = await createExperiment(s, { title: "X", variable: "time", controlContentId: a });
    await deleteContent(s, a);
    expect((await getExperiment(s, id))!.control).toMatchObject({ title: "A", deleted: true });
    await cancelExperiment(s, id);
    await deleteExperiment(s, id);
    expect(await listExperiments(s)).toEqual([]);
    await restoreExperiment(s, id);
    expect((await listExperiments(s))[0]).toMatchObject({ id, status: "cancelled" });
    await expect(startExperiment(s, id)).rejects.toThrow(/planejado/);
  });
});
