import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { createContent, deleteContent, getContent, listBoard, updateContent } from "./content";
import { createIdea, getIdea, updateIdea } from "./ideas";
import { saveProfile } from "./profile";
import {
  addCover,
  applySuggestion,
  approvedForPublishing,
  approveReview,
  awaitingReview,
  deleteReview,
  getReview,
  listReviews,
  OpenIssuesError,
  removeCover,
  restoreReview,
  revokeApproval,
  runReview,
  setFindingState,
  startReview,
} from "./preflight";

const preview = "data:image/jpeg;base64,AAAA";
const metrics = { luma: 0.5, contrast: 0.3, range: 0.7, edges: 0.1, colorfulness: 0.2 };

describe("Creator Preflight reviews", () => {
  it("reuses the review of the same content and platform", async () => {
    const { session: s } = await testSession();
    const c = await createContent(s, { title: "Bolo de cenoura", platforms: [{ platform: "youtube", format: "short" }] });
    const a = await startReview(s, { subjectType: "content", subjectId: c, platform: "youtube" });
    const b = await startReview(s, { subjectType: "content", subjectId: c, platform: "youtube" });
    const other = await startReview(s, { subjectType: "content", subjectId: c, platform: "tiktok" });
    expect(a).toBe(b);
    expect(other).not.toBe(a);
    const [r] = await listReviews(s);
    expect(r).toMatchObject({ state: "draft", runCount: 0 });
  });

  it("runs a partial review, freezes the inputs and never changes the content", async () => {
    const { session: s } = await testSession();
    await saveProfile(s, { mainNiche: "Culinária", avoidTopics: ["política"] });
    const c = await createContent(s, { title: "a".repeat(120), platforms: [{ platform: "youtube", format: "video" }] });
    const id = await startReview(s, { subjectType: "content", subjectId: c, platform: "youtube" });
    await runReview(s, id);
    const r = (await getReview(s, id))!;
    expect(r.run!.number).toBe(1);
    expect(r.run!.methodology).toMatch(/^2026\./);
    expect(r.run!.inputs.title).toHaveLength(120);
    expect(r.run!.analyses.find((a) => a.id === "hook")).toMatchObject({ ran: false, reason: "Sem roteiro." });
    expect(r.findings[0]).toMatchObject({ rule: "yt.title.max", kind: "objective", state: "open" });
    expect(r.state).toBe("issues");
    expect((await getContent(s, c))!.title).toHaveLength(120);
  });

  it("keeps decisions across evaluations and reopens what came back", async () => {
    const { session: s } = await testSession();
    const c = await createContent(s, { title: "a".repeat(120) });
    const id = await startReview(s, { subjectType: "content", subjectId: c, platform: "youtube" });
    await runReview(s, id, ["quality"]);
    let r = (await getReview(s, id))!;
    const title = r.findings.find((f) => f.rule === "yt.title.max")!;
    const empty = r.findings.find((f) => f.rule === "description.empty")!;
    await setFindingState(s, title.id, "resolved");
    await setFindingState(s, empty.id, "dismissed", "Vídeo sem descrição de propósito");
    await runReview(s, id, ["quality"]);
    r = (await getReview(s, id))!;
    expect(r.run!.number).toBe(2);
    expect(r.findings.find((f) => f.rule === "yt.title.max")).toMatchObject({ state: "open", note: "Apareceu de novo nesta avaliação." });
    expect(r.findings.find((f) => f.rule === "description.empty")).toMatchObject({ state: "dismissed", note: "Vídeo sem descrição de propósito" });
    // The first report keeps what it said.
    const first = (await getReview(s, id, r.runs[1]!.id))!;
    expect(first.findings.find((f) => f.rule === "yt.title.max")?.state).toBe("resolved");
  });

  it("applies an accepted suggestion to the same field, and only then", async () => {
    const { session: s } = await testSession();
    const c = await createContent(s, { title: "Antes <depois>", description: "Algo" });
    const id = await startReview(s, { subjectType: "content", subjectId: c, platform: "youtube" });
    await runReview(s, id, ["quality"]);
    const f = (await getReview(s, id))!.findings.find((x) => x.rule === "yt.title.angle")!;
    expect((await getContent(s, c))!.title).toBe("Antes <depois>");
    await applySuggestion(s, f.id, "Antes e depois");
    expect((await getContent(s, c))!.title).toBe("Antes e depois");
    expect((await getReview(s, id))!.findings.find((x) => x.id === f.id)?.state).toBe("applied");
  });

  it("reviews an idea, reading its notes as the script", async () => {
    const { session: s } = await testSession();
    const idea = await createIdea(s, { title: "Pão sem sova" });
    await updateIdea(s, idea, { notes: "Fala galera! Hoje é dia de pão sem sova." });
    const id = await startReview(s, { subjectType: "idea", subjectId: idea, platform: "tiktok" });
    await runReview(s, id, ["quality", "hook"]);
    const r = (await getReview(s, id))!;
    expect(r.findings.map((f) => f.rule)).toContain("hook.opening");
    const desc = r.findings.find((f) => f.rule === "description.empty");
    expect(desc).toBeDefined();
    expect((await getIdea(s, idea))!.notes).toMatch(/Fala galera/);
  });

  it("approves only with an evaluation, asks before approving open issues, and clears approval on re-evaluation", async () => {
    const { session: s } = await testSession();
    const c = await createContent(s, { title: "a".repeat(120), stage: "review" });
    const id = await startReview(s, { subjectType: "content", subjectId: c, platform: "youtube" });
    await expect(approveReview(s, id)).rejects.toThrow(/Avalie/);
    await runReview(s, id, ["quality"]);
    await expect(approveReview(s, id)).rejects.toBeInstanceOf(OpenIssuesError);
    expect(await approvedForPublishing(s, c)).toBe(false);
    expect((await awaitingReview(s)).map((a) => a.id)).toEqual([c]);

    await approveReview(s, id, { acceptOpenIssues: true });
    let r = (await getReview(s, id))!;
    expect(r.state).toBe("approved");
    expect(r.approvalNote).toMatch(/1 problema objetivo aberto/);
    expect(await approvedForPublishing(s, c)).toBe(true);
    expect((await listBoard(s))[0]!.preflightApprovedAt).not.toBeNull();
    expect(await awaitingReview(s)).toEqual([]);

    await updateContent(s, c, { title: "Título certo" });
    await runReview(s, id, ["quality"]);
    r = (await getReview(s, id))!;
    expect(r.approvedAt).toBeNull();
    await approveReview(s, id);
    await revokeApproval(s, id);
    expect(await approvedForPublishing(s, c)).toBe(false);
  });

  it("keeps the review readable when the content is deleted, and deletes softly", async () => {
    const { session: s } = await testSession();
    const c = await createContent(s, { title: "Some daqui" });
    const id = await startReview(s, { subjectType: "content", subjectId: c, platform: "instagram" });
    await runReview(s, id, ["quality"]);
    await deleteContent(s, c);
    const r = (await getReview(s, id))!;
    expect(r).toMatchObject({ title: "Some daqui", subjectExists: false });
    await expect(runReview(s, id)).rejects.toThrow(/excluído/);
    await deleteReview(s, id);
    expect(await listReviews(s)).toEqual([]);
    await restoreReview(s, id);
    expect(await listReviews(s)).toHaveLength(1);
  });

  it("stores cover versions as previews and analyses them", async () => {
    const { session: s } = await testSession();
    const c = await createContent(s, { title: "Capa", platforms: [{ platform: "youtube", format: "video" }] });
    const id = await startReview(s, { subjectType: "content", subjectId: c, platform: "youtube" });
    await expect(addCover(s, id, { fileName: "x.png", width: 10, height: 10, bytes: 1, preview: "https://x", metrics })).rejects.toThrow(/prévia/);
    const a = await addCover(s, id, { fileName: "a.png", width: 1280, height: 720, bytes: 200_000, preview, metrics });
    await addCover(s, id, { fileName: "b.png", width: 500, height: 500, bytes: 200_000, preview, metrics });
    await runReview(s, id, ["cover"]);
    let r = (await getReview(s, id))!;
    expect(r.covers.map((x) => x.label)).toEqual(["Versão A", "Versão B"]);
    expect(r.findings.every((f) => f.title.startsWith("Versão B"))).toBe(true);
    expect(r.run!.inputs.covers?.map((x) => x.label)).toEqual(["Versão A", "Versão B"]);
    await removeCover(s, a);
    r = (await getReview(s, id))!;
    expect(r.covers.map((x) => x.label)).toEqual(["Versão B"]);
  });
});
