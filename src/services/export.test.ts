import { describe, expect, it } from "vitest";
import { testSession } from "@/test/memoryDb";
import { EXPORT_TABLES, buildJsonExport } from "./export";
import { addAssets } from "./repos/assets";

describe("full export", () => {
  it("includes every table that holds the user's data", async () => {
    const { session } = await testSession();
    // Every table with a soft-delete column is user data.
    const tables = await session.driver.select<{ name: string; sql: string }>(
      "SELECT name, sql FROM sqlite_master WHERE type = 'table'",
    );
    const userTables = tables.filter((t) => /\bdeleted_at\b/.test(t.sql)).map((t) => t.name);
    expect([...userTables].sort()).toEqual([...EXPORT_TABLES].sort());
  });

  it("carries the asset library", async () => {
    const { session } = await testSession();
    await addAssets(session, [{ path: "/v/a.mp4" }]);
    const out = JSON.parse(await buildJsonExport(session, "test"));
    expect(out.tables.assets).toHaveLength(1);
  });
});
