import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { createCarousel } from "./carousels";
import { createContent } from "./content";
import {
  addTarget,
  checkTarget,
  copyParts,
  createPublication,
  getPublication,
  listPublications,
  progress,
  removePublication,
  removeTarget,
  restorePublication,
  setTargetStatus,
  updatePublication,
  updateTarget,
} from "./publisher";

describe("Publisher repository", () => {
  it("splits the text into title, description and hashtags to copy one by one", async () => {
    const { session } = await testSession();
    const id = await createPublication(session, {
      title: "Pão caseiro",
      caption: "Receita completa #pao #receita\n\nPasso a passo no vídeo #pao\nE-mail: a#b",
      targets: [
        { platform: "youtube", format: "video" },
        { platform: "tiktok", format: "video" },
      ],
    });
    const yt = (await getPublication(session, id))!.targets[0]!;
    await updateTarget(session, id, yt.id, { title: "Pão caseiro em 3 passos" });
    const p = (await getPublication(session, id))!;
    expect(copyParts(p, p.targets[0]!)).toEqual({
      title: "Pão caseiro em 3 passos",
      description: "Receita completa\n\nPasso a passo no vídeo\nE-mail: a#b",
      hashtags: "#pao #receita",
    });
    expect(copyParts(p, p.targets[1]!).title).toBe("Pão caseiro");
  });

  it("starts from a content: title, description and one destination per platform", async () => {
    const { session } = await testSession();
    const c = await createContent(session, {
      title: "Pão de fermentação natural",
      description: "Receita completa #pao",
      platforms: [
        { platform: "youtube", format: "video" },
        { platform: "instagram", format: "reel" },
      ],
    });
    const id = await createPublication(session, { contentItemId: c });
    const p = (await getPublication(session, id))!;
    expect(p).toMatchObject({ title: "Pão de fermentação natural", caption: "Receita completa #pao", contentTitle: "Pão de fermentação natural" });
    expect(p.targets.map((t) => [t.platform, t.format, t.title, t.status])).toEqual([
      ["youtube", "video", "Pão de fermentação natural", "draft"],
      ["instagram", "reel", "", "draft"],
    ]);
    expect(await listPublications(session)).toHaveLength(1);
  });

  it("starts from a carousel as a carousel post on its platform", async () => {
    const { session } = await testSession();
    const k = await createCarousel(session, { title: "5 erros", platform: "tiktok" });
    const p = (await getPublication(session, await createPublication(session, { carouselId: k })))!;
    expect(p).toMatchObject({ title: "5 erros", carouselTitle: "5 erros" });
    expect(p.targets.map((t) => [t.platform, t.format])).toEqual([["tiktok", "carousel"]]);
    expect(checkTarget(p, p.targets[0]!).filter((i) => i.level === "error")).toEqual([]);
  });

  it("keeps each destination independent", async () => {
    const { session, clock } = await testSession();
    const id = await createPublication(session, { title: "Vlog", targets: [{ platform: "youtube", format: "video" }, { platform: "tiktok", format: "video" }] });
    let p = (await getPublication(session, id))!;
    const [yt, tt] = p.targets;
    await updateTarget(session, id, tt!.id, { scheduledAt: session.now() + 86_400_000 });
    p = (await getPublication(session, id))!;
    expect(p.targets.find((t) => t.id === tt!.id)).toMatchObject({ status: "scheduled", scheduledTz: "America/Sao_Paulo" });
    expect(p.targets.find((t) => t.id === yt!.id)!.status).toBe("draft");

    await setTargetStatus(session, id, yt!.id, "requires_user_action");
    clock.advance(1000);
    await setTargetStatus(session, id, yt!.id, "published", { url: "https://youtu.be/abc" });
    p = (await getPublication(session, id))!;
    expect(p.targets.find((t) => t.id === yt!.id)).toMatchObject({ status: "published", publishedUrl: "https://youtu.be/abc" });
    expect(p.targets.find((t) => t.id === tt!.id)!.status).toBe("scheduled");
    expect(progress(p)).toEqual({ done: 1, total: 2 });

    await expect(setTargetStatus(session, id, tt!.id, "published", { url: "javascript:alert(1)" })).rejects.toThrow("https://");
    await setTargetStatus(session, id, tt!.id, "skipped");
    expect(progress((await getPublication(session, id))!)).toEqual({ done: 1, total: 1 });

    await updateTarget(session, id, tt!.id, { scheduledAt: null });
    await expect(setTargetStatus(session, id, tt!.id, "scheduled")).rejects.toThrow("Escolha uma data");

    await expect(addTarget(session, id, "youtube")).rejects.toThrow("já está");
    const ig = await addTarget(session, id, "instagram", "carousel");
    await removeTarget(session, id, ig);
    expect((await getPublication(session, id))!.targets).toHaveLength(2);
  });

  it("checks each destination against its platform's limits", async () => {
    const { session } = await testSession();
    const id = await createPublication(session, {
      title: "x",
      targets: [
        { platform: "youtube", format: "video" },
        { platform: "instagram", format: "reel" },
        { platform: "tiktok", format: "video" },
      ],
    });
    await updatePublication(session, id, { caption: "#a #b #c #d #e #f", filePath: "C:\\v\\foto.png" });
    let p = (await getPublication(session, id))!;
    const yt = p.targets.find((t) => t.platform === "youtube");
    const tt = p.targets.find((t) => t.platform === "tiktok");
    await updateTarget(session, id, yt!.id, { title: "a".repeat(101) + "<" });
    await updateTarget(session, id, tt!.id, { caption: "x".repeat(2300) });
    p = (await getPublication(session, id))!;
    const on = (pl: string) => p.targets.find((t) => t.platform === pl)!;
    const texts = (pl: string) => checkTarget(p, on(pl)).map((x) => `${x.level}: ${x.text}`);
    expect(texts("youtube")).toEqual(
      expect.arrayContaining([expect.stringContaining("error: Título com 102 caracteres"), "error: O título não pode ter < nem >.", expect.stringContaining("precisa de um vídeo")]),
    );
    expect(texts("instagram")).toEqual(expect.arrayContaining(["error: 6 hashtags; o Instagram aceita até 5.", expect.stringContaining("Um Reel precisa de um vídeo")]));
    expect(texts("tiktok")).toEqual(expect.arrayContaining([expect.stringContaining("warning: Legenda com 2300 caracteres")]));

    await updatePublication(session, id, { filePath: "C:\\v\\video.MP4", caption: "#pao" });
    p = (await getPublication(session, id))!;
    expect(checkTarget(p, p.targets.find((t) => t.platform === "instagram")!)).toEqual([]);
  });

  it("removes and restores a publication", async () => {
    const { session } = await testSession();
    const id = await createPublication(session, { title: "Some", targets: [] });
    const at = await removePublication(session, id);
    expect(await listPublications(session)).toEqual([]);
    await restorePublication(session, id, at);
    expect(await listPublications(session)).toHaveLength(1);
  });
});
