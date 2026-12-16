import { describe, expect, it } from "vitest";
import initSqlJs from "sql.js";
import { SqlJsDriver } from "./sqljs";
import { MIGRATIONS } from "./migrations";
import { createSession } from "../session";
import { createIdea, getIdea } from "../repos/ideas";
import { loadSettings, saveSetting } from "../repos/settings";

describe("SQLite driver parity with the desktop bridge", () => {
  it("loads the shared migration files", () => {
    expect(MIGRATIONS[0]).toMatchObject({ version: 1, name: "core" });
  });

  it("refuses the statements the Rust bridge refuses", async () => {
    const d = await SqlJsDriver.open(await initSqlJs(), "memory");
    await expect(d.select("PRAGMA table_info(ideas)")).rejects.toMatchObject({ code: "forbidden" });
    await expect(d.select("SELECT * FROM app_migrations")).rejects.toMatchObject({ code: "forbidden" });
  });

  it("rolls back a failing batch completely", async () => {
    const d = await SqlJsDriver.open(await initSqlJs(), "memory");
    await expect(
      d.batch([
        { sql: "INSERT INTO ideas (id, title, created_at, updated_at) VALUES ('a', 'ok', 1, 1)" },
        { sql: "INSERT INTO ideas (id, title, created_at, updated_at) VALUES ('b', '', 1, 1)" },
      ]),
    ).rejects.toMatchObject({ code: "constraint" });
    expect(await d.select("SELECT * FROM ideas")).toHaveLength(0);
  });

  it("persists data across a close and reopen of the database image", async () => {
    const SQL = await initSqlJs();
    const first = await SqlJsDriver.open(SQL, "memory");
    const s1 = await createSession(first);
    const id = await createIdea(s1, { title: "Sobrevive ao reinício" });
    await saveSetting(s1, "general.weekStartsOn", 1);
    const image = first.raw().export();

    const second = await SqlJsDriver.open(SQL, "memory", image);
    const s2 = await createSession(second);
    expect(s2.deviceId).toBe(s1.deviceId); // same installation identity
    expect((await getIdea(s2, id))?.title).toBe("Sobrevive ao reinício");
    expect((await loadSettings(s2))["general.weekStartsOn"]).toBe(1);
  });
});

describe("installation identity", () => {
  it("is created once even when two sessions start at the same time", async () => {
    const d = await SqlJsDriver.open(await initSqlJs(), "memory");
    const [a, b] = await Promise.all([createSession(d), createSession(d)]);
    expect(a.deviceId).toBe(b.deviceId);
    expect(await d.select("SELECT * FROM sync_devices")).toHaveLength(1);
  });
});
