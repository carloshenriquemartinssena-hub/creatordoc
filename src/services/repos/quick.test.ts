import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { wallTimeToUtc } from "@/lib/zoned";
import { addAssets, listAssets } from "./assets";
import { getContent } from "./content";
import { getPublication } from "./publisher";
import { composeCaption, normalizeHashtag, parseHashtags, quickCreate, type QuickInput } from "./quick";

const base: QuickInput = {
  filePath: "C:\\Videos\\pao.mp4",
  title: "Pão de fermentação natural",
  description: "Receita completa, passo a passo.",
  hashtags: ["#pao", "receita"],
  targets: [
    { platform: "youtube", format: "short" },
    { platform: "instagram", format: "reel" },
  ],
  schedule: null,
  cover: null,
};

describe("Quick creation", () => {
  it("normalizes hashtags and drops repeats", () => {
    expect(normalizeHashtag("  ##Receita Fácil! ")).toBe("#ReceitaFácil");
    expect(normalizeHashtag("#")).toBeNull();
    expect(parseHashtags("pao, #Pao receita\n#dica;;")).toEqual(["#pao", "#receita", "#dica"]);
  });

  it("puts the hashtags on their own line after the description", () => {
    expect(composeCaption(" Texto ", ["#a", "#b"])).toBe("Texto\n\n#a #b");
    expect(composeCaption("", ["#a"])).toBe("#a");
    expect(composeCaption("Só texto", [])).toBe("Só texto");
  });

  it("writes a ready content and its publication with the file, texts and networks", async () => {
    const { session } = await testSession();
    const { contentId, publicationId } = await quickCreate(session, base);
    const c = (await getContent(session, contentId))!;
    expect(c).toMatchObject({ title: base.title, description: base.description, stage: "ready", filePath: base.filePath });
    expect(c.platforms).toEqual(base.targets);
    const p = (await getPublication(session, publicationId))!;
    expect(p).toMatchObject({
      title: base.title,
      caption: "Receita completa, passo a passo.\n\n#pao #receita",
      filePath: base.filePath,
      contentItemId: contentId,
    });
    expect(p.targets.map((t) => [t.platform, t.format, t.title, t.status, t.scheduledAt])).toEqual([
      ["youtube", "short", base.title, "draft", null],
      ["instagram", "reel", "", "draft", null],
    ]);
  });

  it("uses the YouTube title and the date on every network", async () => {
    const { session } = await testSession();
    const { contentId, publicationId } = await quickCreate(session, {
      ...base,
      youtubeTitle: "  Pão caseiro   sem segredo ",
      schedule: { date: "2027-01-10", minutes: null },
    });
    const at = wallTimeToUtc("2027-01-10", 18 * 60, session.tz());
    const p = (await getPublication(session, publicationId))!;
    expect(p.targets.map((t) => [t.title, t.status, t.scheduledAt])).toEqual([
      ["Pão caseiro sem segredo", "scheduled", at],
      ["", "scheduled", at],
    ]);
    const c = (await getContent(session, contentId))!;
    expect(c.status).toBe("scheduled");
  });

  it("lists the cover as a thumbnail linked to the content, reusing a file already listed", async () => {
    const { session } = await testSession();
    const first = await quickCreate(session, { ...base, cover: { path: "C:\\Capas\\pao.png" } });
    let assets = await listAssets(session);
    expect(assets).toHaveLength(1);
    expect(assets[0]).toMatchObject({ kind: "thumbnail", name: "pao.png" });

    await addAssets(session, [{ path: "C:\\Capas\\outra.jpg" }]);
    const second = await quickCreate(session, { ...base, title: "Outro", cover: { path: "c:\\capas\\OUTRA.jpg" } });
    assets = await listAssets(session);
    expect(assets).toHaveLength(2);
    const links = await session.driver.select<{ content_item_id: string; asset_id: string }>(
      "SELECT content_item_id, asset_id FROM content_assets WHERE deleted_at IS NULL ORDER BY content_item_id",
    );
    expect(links.map((l) => l.content_item_id).sort()).toEqual([first.contentId, second.contentId].sort());
  });

  it("refuses without a title or a network and writes nothing", async () => {
    const { session } = await testSession();
    await expect(quickCreate(session, { ...base, targets: [] })).rejects.toThrow("Escolha pelo menos uma rede.");
    await expect(quickCreate(session, { ...base, title: "  " })).rejects.toThrow();
    const n = await session.driver.select<{ n: number }>("SELECT COUNT(*) AS n FROM content_items");
    expect(n[0]!.n).toBe(0);
  });
});
