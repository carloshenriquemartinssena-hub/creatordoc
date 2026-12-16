import { invoke } from "@tauri-apps/api/core";
import { DbError, type Row, type SqlDriver, type SqlValue, type Statement } from "./types";

function asDbError(e: unknown): DbError {
  if (e && typeof e === "object" && "code" in e && "message" in e) {
    return new DbError(String((e as { code: unknown }).code), String((e as { message: unknown }).message));
  }
  return new DbError("other", String(e));
}

export class TauriDriver implements SqlDriver {
  readonly kind = "tauri" as const;

  async select<T = Row>(sql: string, params: SqlValue[] = []): Promise<T[]> {
    try {
      return await invoke<T[]>("db_select", { sql, params });
    } catch (e) {
      throw asDbError(e);
    }
  }

  async batch(statements: Statement[]): Promise<{ rowsAffected: number }> {
    try {
      return await invoke<{ rowsAffected: number }>("db_batch", {
        statements: statements.map((s) => ({ sql: s.sql, params: s.params ?? [] })),
      });
    } catch (e) {
      throw asDbError(e);
    }
  }
}
