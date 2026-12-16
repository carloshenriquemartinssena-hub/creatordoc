/** Values accepted by the SQL bridge. Booleans are stored as 0/1. */
export type SqlValue = string | number | boolean | null;
export type Row = Record<string, SqlValue>;

export interface Statement {
  sql: string;
  params?: SqlValue[];
}

/**
 * The only door to persistence. Three implementations share one contract:
 *   - `tauri`: the desktop app; Rust owns the SQLite connection.
 *   - `browser`: SQLite compiled to WebAssembly, for UI development in a browser.
 *   - `memory`: same engine in Node, for the test suite.
 * All of them run the same migration files from src-tauri/migrations.
 */
export interface SqlDriver {
  readonly kind: "tauri" | "browser" | "memory";
  select<T = Row>(sql: string, params?: SqlValue[]): Promise<T[]>;
  /** Runs every statement in one transaction: all apply, or none does. */
  batch(statements: Statement[]): Promise<{ rowsAffected: number }>;
}

export class DbError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "DbError";
  }
}
