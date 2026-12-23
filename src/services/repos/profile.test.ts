import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { ValidationError } from "../session";
import { cleanTopics, EMPTY_PROFILE, getProfile, MAX_AVATAR_CHARS, PROFILE_ID, profileIsFilled, saveProfile } from "./profile";

describe("Creator Profile", () => {
  it("reads as empty before the first save", async () => {
    const { session } = await testSession();
    const p = await getProfile(session);
    expect(p).toEqual(EMPTY_PROFILE);
    expect(profileIsFilled(p)).toBe(false);
  });

  it("creates the single profile row and records the change for sync", async () => {
    const { session, driver } = await testSession();
    const saved = await saveProfile(session, {
      mainNiche: "  Tecnologia   acessível ",
      platforms: ["youtube", "tiktok"],
      formats: ["short_video"],
      postsPerWeek: 3,
    });
    expect(saved.mainNiche).toBe("Tecnologia acessível");
    expect(saved.updatedAt).toBe(session.now());
    expect(profileIsFilled(saved)).toBe(true);

    const rows = await driver.select<{ id: string; version: number; device_id: string }>(
      "SELECT id, version, device_id FROM creator_profiles",
    );
    expect(rows).toEqual([{ id: PROFILE_ID, version: 1, device_id: session.deviceId }]);
    const changes = await driver.select<{ op: string }>(
      "SELECT op FROM sync_changes WHERE entity = 'creator_profiles' ORDER BY seq",
    );
    expect(changes.map((c) => c.op)).toEqual(["insert"]);
  });

  it("updates in place, keeping fields the patch leaves out", async () => {
    const { session, driver, clock } = await testSession();
    await saveProfile(session, { mainNiche: "Games", platforms: ["youtube"], language: "pt-BR" });
    clock.advance(1000);
    await saveProfile(session, { audience: "Jogadores casuais de 18 a 30 anos", region: "PT" });

    const p = await getProfile(session);
    expect(p).toMatchObject({
      mainNiche: "Games",
      platforms: ["youtube"],
      audience: "Jogadores casuais de 18 a 30 anos",
      region: "PT",
      updatedAt: session.now(),
    });
    const [row] = await driver.select<{ version: number; n: number }>(
      "SELECT version, (SELECT COUNT(*) FROM creator_profiles) AS n FROM creator_profiles",
    );
    expect(row).toEqual({ version: 2, n: 1 });
  });

  it("allows at most two secondary niches, deduplicated without regard to accents", async () => {
    const { session } = await testSession();
    const p = await saveProfile(session, { secondaryNiches: ["Educação", "educacao", " Finanças "] });
    expect(p.secondaryNiches).toEqual(["Educação", "Finanças"]);
    await expect(saveProfile(session, { secondaryNiches: ["A", "B", "C"] })).rejects.toThrow(ValidationError);
    expect((await getProfile(session)).secondaryNiches).toEqual(["Educação", "Finanças"]);
  });

  it("refuses values outside the offered lists", async () => {
    const { session } = await testSession();
    // Values typed by a caller that bypasses the interface must still be refused.
    const bad = [
      { platforms: ["facebook"] },
      { formats: ["hologram"] },
      { objectives: ["viralizar"] },
      { language: "klingon" },
      { region: "Atlântida" },
      { postsPerWeek: -1 },
      { postsPerWeek: 2.5 },
      { postsPerWeek: 51 },
    ] as const;
    for (const patch of bad) {
      await expect(saveProfile(session, patch as never)).rejects.toThrow(ValidationError);
    }
    expect((await getProfile(session)).updatedAt).toBeNull();
  });

  it("keeps 'Learn From My Content' off until it is turned on", async () => {
    const { session } = await testSession();
    expect((await saveProfile(session, { mainNiche: "Culinária" })).learnFromContent).toBe(false);
    expect((await saveProfile(session, { learnFromContent: true })).learnFromContent).toBe(true);
    expect((await getProfile(session)).learnFromContent).toBe(true);
  });

  it("reads a damaged list cell as empty instead of failing", async () => {
    const { session, driver } = await testSession();
    await saveProfile(session, { mainNiche: "Música", platforms: ["instagram"] });
    await driver.batch([{ sql: "UPDATE creator_profiles SET platforms = 'not json', formats = '[\"short_video\", 3, \"x\"]'" }]);
    const p = await getProfile(session);
    expect(p.platforms).toEqual([]);
    expect(p.formats).toEqual(["short_video"]);
  });

  it("is included in the full JSON export", async () => {
    const { session } = await testSession();
    await saveProfile(session, { mainNiche: "Viagem" });
    const { buildJsonExport } = await import("../export");
    const data = JSON.parse(await buildJsonExport(session, "test"));
    expect(data.tables.creator_profiles).toHaveLength(1);
    expect(data.tables.creator_profiles[0].main_niche).toBe("Viagem");
  });
});

describe("cleanTopics", () => {
  it("trims, collapses spaces, drops blanks and caps the list", () => {
    expect(cleanTopics(["  política ", "", "Politica", "fofoca  de  famosos"])).toEqual(["política", "fofoca de famosos"]);
    expect(cleanTopics(Array.from({ length: 30 }, (_, i) => `tema ${i}`))).toHaveLength(20);
  });
});

describe("creator identity (0.12)", () => {
  it("saves name, @ per network and photo, cleaning links and the @", async () => {
    const { session } = await testSession();
    await saveProfile(session, { mainNiche: "Culinária" });
    const avatar = "data:image/jpeg;base64,/9j/AAAA";
    const p = await saveProfile(session, {
      displayName: "  Carlos   Sena ",
      handles: { youtube: "@CarlosCozinha", tiktok: "https://www.tiktok.com/@carlos.cozinha?lang=pt", instagram: " " },
      avatar,
    });
    expect(p).toMatchObject({ displayName: "Carlos Sena", handles: { youtube: "CarlosCozinha", tiktok: "carlos.cozinha" }, avatar });
    const again = await getProfile(session);
    expect(again.handles).toEqual({ youtube: "CarlosCozinha", tiktok: "carlos.cozinha" });
    expect(again.mainNiche).toBe("Culinária");
    expect(again.avatar).toBe(avatar);
  });

  it("refuses a bad @, a non-image photo and a photo too large", async () => {
    const { session } = await testSession();
    await expect(saveProfile(session, { handles: { youtube: "meu canal!" } })).rejects.toThrow(/só pode ter/);
    await expect(saveProfile(session, { avatar: "https://x.com/a.png" })).rejects.toThrow(/JPEG, PNG ou WebP/);
    await expect(saveProfile(session, { avatar: `data:image/jpeg;base64,${"A".repeat(MAX_AVATAR_CHARS)}` })).rejects.toThrow(/grande demais/);
  });
});
