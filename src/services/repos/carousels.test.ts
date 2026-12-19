import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { createContent } from "./content";
import {
  addSlide,
  checkCarousel,
  createCarousel,
  duplicateCarousel,
  duplicateSlide,
  getCarousel,
  listCarousels,
  moveSlide,
  parseTheme,
  removeCarousel,
  removeSlide,
  restoreCarousel,
  restoreSlide,
  updateCarousel,
  updateSlide,
} from "./carousels";

describe("Carousel Studio repository", () => {
  it("creates a carousel with a starting outline and lists it", async () => {
    const { session } = await testSession();
    const content = await createContent(session, { title: "Pão caseiro" });
    const id = await createCarousel(session, { title: "  5 erros  do pão ", contentItemId: content });
    const k = await getCarousel(session, id);
    expect(k).toMatchObject({ title: "5 erros do pão", platform: "instagram", ratio: "4:5", contentTitle: "Pão caseiro", slideCount: 4 });
    expect(k!.slides.map((s) => s.layout)).toEqual(["cover", "text", "list", "cta"]);
    expect((await listCarousels(session)).map((c) => c.id)).toEqual([id]);
    await expect(createCarousel(session, { title: "  " })).rejects.toThrow("Dê um nome");
  });

  it("adds, duplicates, reorders, edits and removes slides with undo", async () => {
    const { session, clock } = await testSession();
    const id = await createCarousel(session, { title: "Dicas" });
    let k = (await getCarousel(session, id))!;
    const [cover, text] = k.slides;
    clock.advance(10);
    const added = await addSlide(session, id, "image", cover!.id);
    k = (await getCarousel(session, id))!;
    expect(k.slides.map((s) => s.id).indexOf(added)).toBe(1);

    await updateSlide(session, id, text!.id, { heading: "Use farinha forte", body: "Mais proteína,\nmais estrutura.", background: "#112233" });
    clock.advance(10);
    const copy = await duplicateSlide(session, id, text!.id);
    k = (await getCarousel(session, id))!;
    const i = k.slides.findIndex((s) => s.id === copy);
    expect(k.slides[i - 1]!.id).toBe(text!.id);
    expect(k.slides[i]).toMatchObject({ heading: "Use farinha forte", body: "Mais proteína,\nmais estrutura.", background: "#112233" });

    await moveSlide(session, id, copy, 0);
    k = (await getCarousel(session, id))!;
    expect(k.slides[0]!.id).toBe(copy);
    expect(k.slides.map((s) => s.position)).toEqual([1, 2, 3, 4, 5, 6]);

    const at = await removeSlide(session, id, copy);
    expect((await getCarousel(session, id))!.slides).toHaveLength(5);
    await restoreSlide(session, id, copy, at);
    expect((await getCarousel(session, id))!.slides).toHaveLength(6);
    await expect(updateSlide(session, id, copy, { background: "red" })).rejects.toThrow("Cor inválida");
  });

  it("keeps the theme valid whatever is stored", async () => {
    const { session } = await testSession();
    const id = await createCarousel(session, { title: "Tema" });
    await updateCarousel(session, id, { theme: { accent: "#ABCDEF", align: "center", signature: "@meucanal" }, ratio: "9:16", platform: "tiktok" });
    const k = (await getCarousel(session, id))!;
    expect(k.theme).toMatchObject({ accent: "#abcdef", align: "center", signature: "@meucanal", background: "#18191d" });
    expect(k).toMatchObject({ ratio: "9:16", platform: "tiktok" });
    expect(parseTheme("{not json")).toMatchObject({ background: "#18191d", font: "sans", numbers: true });
    expect(parseTheme(JSON.stringify({ background: "javascript:alert(1)", font: "comic" }))).toMatchObject({ background: "#18191d", font: "sans" });
  });

  it("duplicates and soft-deletes whole carousels", async () => {
    const { session, clock } = await testSession();
    const id = await createCarousel(session, { title: "Original" });
    clock.advance(10);
    const copy = await duplicateCarousel(session, id);
    expect((await getCarousel(session, copy))).toMatchObject({ title: "Original (cópia)", slideCount: 4 });
    const at = await removeCarousel(session, id);
    expect((await listCarousels(session)).map((c) => c.id)).toEqual([copy]);
    await restoreCarousel(session, id, at);
    expect(await listCarousels(session)).toHaveLength(2);
  });

  it("says what stops an export, per platform", async () => {
    const { session } = await testSession();
    const id = await createCarousel(session, { title: "Checagem", platform: "tiktok", ratio: "4:5" });
    let k = (await getCarousel(session, id))!;
    let issues = checkCarousel(k);
    expect(issues.filter((x) => x.level === "error").map((x) => x.slide)).toEqual([1, 2, 3, 4]);
    expect(issues.some((x) => x.level === "warning" && x.text.includes("9:16"))).toBe(true);

    for (const s of k.slides) await updateSlide(session, id, s.id, { heading: "Ok" });
    await updateSlide(session, id, k.slides[1]!.id, { layout: "image" });
    k = (await getCarousel(session, id))!;
    issues = checkCarousel(k);
    expect(issues.filter((x) => x.level === "error").map((x) => x.text)).toEqual(["Slide 2: escolha uma imagem ou troque o tipo do slide."]);
    await updateSlide(session, id, k.slides[1]!.id, { imagePath: "C:\\fotos\\pao.jpg" });
    expect(checkCarousel((await getCarousel(session, id))!).filter((x) => x.level === "error")).toEqual([]);

    const ig = await createCarousel(session, { title: "Um slide" });
    const one = (await getCarousel(session, ig))!;
    for (const s of one.slides.slice(1)) await removeSlide(session, ig, s.id);
    await updateSlide(session, ig, one.slides[0]!.id, { heading: "Só capa" });
    expect(checkCarousel((await getCarousel(session, ig))!)[0]!.text).toContain("de 2 a 20");
  });
});
