import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import {
  addAssets,
  assetContents,
  assetSummary,
  getAsset,
  guessKind,
  linkAsset,
  listAssets,
  recordFileCheck,
  relocateAsset,
  removeAsset,
  restoreAsset,
  setAssetTags,
  unlinkAsset,
  updateAsset,
} from "./assets";
import { createContent, deleteContent } from "./content";
import { ValidationError } from "../session";

describe("Asset Manager repository", () => {
  it("guesses the kind from the file name", () => {
    expect(guessKind("C:\\Videos\\vlog.MP4")).toBe("video");
    expect(guessKind("D:/capas/thumb-ep3.png")).toBe("thumbnail");
    expect(guessKind("logo_canal.svg")).toBe("logo");
    expect(guessKind("musica.wav")).toBe("audio");
    expect(guessKind("roteiro.docx")).toBe("document");
    expect(guessKind("projeto.prproj")).toBe("other");
  });

  it("lists a file once, by reference, with what was read about it", async () => {
    const { session } = await testSession();
    const r1 = await addAssets(session, [
      { path: "C:\\Videos\\Vlog 01.mp4", sizeBytes: 1_500_000, modifiedAt: 10, exists: true },
      { path: "C:\\Videos\\capa.png", sizeBytes: 200 },
    ]);
    expect(r1.added).toHaveLength(2);
    // Same path, any case: not duplicated.
    const r2 = await addAssets(session, [{ path: "c:\\videos\\vlog 01.MP4" }]);
    expect(r2.added).toHaveLength(0);
    expect(r2.alreadyListed).toEqual(["c:\\videos\\vlog 01.MP4"]);
    const all = await listAssets(session);
    expect(all.map((a) => a.name).sort()).toEqual(["Vlog 01.mp4", "capa.png"]);
    const vlog = all.find((a) => a.ext === "mp4")!;
    expect(vlog).toMatchObject({ kind: "video", sizeBytes: 1_500_000, missing: false, path: "C:\\Videos\\Vlog 01.mp4" });
    expect(vlog.checkedAt).not.toBeNull();
  });

  it("searches without accents across name, notes and tags, and filters", async () => {
    const { session } = await testSession();
    const { added } = await addAssets(session, [{ path: "/m/abertura.mp3" }, { path: "/m/b-roll praia.mov" }]);
    await updateAsset(session, added[0]!, { notes: "Trilha da introdução" });
    await setAssetTags(session, added[1]!, ["Viagem", "#viagem", "verão"]);
    expect((await listAssets(session, { search: "introducao" })).map((a) => a.id)).toEqual([added[0]]);
    expect((await listAssets(session, { search: "VERAO" })).map((a) => a.id)).toEqual([added[1]]);
    expect((await listAssets(session, { tag: "viagem" })).map((a) => a.id)).toEqual([added[1]]);
    expect((await listAssets(session, { kind: "audio" })).map((a) => a.id)).toEqual([added[0]]);
    expect((await getAsset(session, added[1]!))!.tags).toEqual(["verão", "Viagem"]);
  });

  it("links assets to contents and forgets links of deleted contents", async () => {
    const { session } = await testSession();
    const { added } = await addAssets(session, [{ path: "/v/a.mp4" }]);
    const c1 = await createContent(session, { title: "Episódio 1" });
    const c2 = await createContent(session, { title: "Episódio 2" });
    await linkAsset(session, c1, added[0]!);
    await linkAsset(session, c1, added[0]!); // twice: still one link
    await linkAsset(session, c2, added[0]!);
    expect((await getAsset(session, added[0]!))!.contentCount).toBe(2);
    expect((await listAssets(session, { contentId: c1 })).map((a) => a.id)).toEqual(added);
    await unlinkAsset(session, c2, added[0]!);
    await deleteContent(session, c1);
    expect((await getAsset(session, added[0]!))!.contentCount).toBe(0);
    expect(await assetContents(session, added[0]!)).toEqual([]);
  });

  it("marks missing files, writes only what changed, and relocates", async () => {
    const { session, clock } = await testSession();
    const { added } = await addAssets(session, [{ path: "/v/a.mp4", sizeBytes: 5 }, { path: "/v/b.mp4", sizeBytes: 7 }]);
    const [a, b] = added as [string, string];
    clock.advance(1000);
    const changed = await recordFileCheck(session, [
      { id: a, path: "/v/a.mp4", exists: false },
      { id: b, path: "/v/b.mp4", exists: true, sizeBytes: 7 },
    ]);
    expect(changed).toBe(1);
    expect((await listAssets(session, { missingOnly: true })).map((x) => x.id)).toEqual([a]);
    expect((await assetSummary(session)).missing).toBe(1);
    await relocateAsset(session, a, { path: "/novo/a.mp4", sizeBytes: 9 });
    const moved = (await getAsset(session, a))!;
    expect(moved).toMatchObject({ path: "/novo/a.mp4", missing: false, sizeBytes: 9 });
    await expect(relocateAsset(session, a, { path: "/V/B.mp4" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("removes from the library without touching the file, and undoes it", async () => {
    const { session, clock } = await testSession();
    const { added } = await addAssets(session, [{ path: "/v/a.mp4" }]);
    const id = added[0]!;
    const c = await createContent(session, { title: "Ep" });
    await linkAsset(session, c, id);
    await setAssetTags(session, id, ["bruto"]);
    clock.advance(10);
    const when = await removeAsset(session, id);
    expect(await listAssets(session)).toEqual([]);
    // Still in the database (soft delete).
    const rows = await session.driver.select<{ n: number }>("SELECT COUNT(*) AS n FROM assets WHERE id = ?", [id]);
    expect(rows[0]!.n).toBe(1);
    clock.advance(10);
    await restoreAsset(session, id, when);
    const back = (await getAsset(session, id))!;
    expect(back.tags).toEqual(["bruto"]);
    expect(back.contentCount).toBe(1);
  });

  it("refuses to restore when the same file was added again", async () => {
    const { session, clock } = await testSession();
    const { added } = await addAssets(session, [{ path: "/v/a.mp4" }]);
    const when = await removeAsset(session, added[0]!);
    clock.advance(10);
    await addAssets(session, [{ path: "/v/a.mp4" }]);
    await expect(restoreAsset(session, added[0]!, when)).rejects.toBeInstanceOf(ValidationError);
  });

  it("records every write in the change log for sync", async () => {
    const { session } = await testSession();
    await addAssets(session, [{ path: "/v/a.mp4" }]);
    const log = await session.driver.select<{ entity: string }>("SELECT entity FROM sync_changes WHERE entity = 'assets'");
    expect(log).toHaveLength(1);
  });
});
