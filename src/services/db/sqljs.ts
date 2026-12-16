import type { Database, SqlJsStatic } from "sql.js";
import { fold } from "./fold";
import { MIGRATIONS } from "./migrations";
import { DbError, type Row, type SqlDriver, type SqlValue, type Statement } from "./types";

// Mirrors the Rust bridge guard so tests fail exactly where the desktop app would.
const FORBIDDEN = new Set(["ATTACH", "DETACH", "PRAGMA", "VACUUM", "LOAD_EXTENSION", "APP_MIGRATIONS"]);

function guard(sql: string) {
  for (const word of sql.toUpperCase().split(/[^A-Z0-9_]+/)) {
    if (FORBIDDEN.has(word)) throw new DbError("forbidden", `Instrução não permitida pela ponte SQL: ${word}`);
  }
}

function bind(params: SqlValue[] = []) {
  return params.map((p) => (typeof p === "boolean" ? (p ? 1 : 0) : p));
}

function toDbError(e: unknown): DbError {
  const message = e instanceof Error ? e.message : String(e);
  const code = /constraint/i.test(message) ? "constraint" : "sqlite";
  return new DbError(code, message);
}

export function migrate(db: Database) {
  db.exec(`CREATE TABLE IF NOT EXISTS app_migrations (
    version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at INTEGER NOT NULL
  ) STRICT;`);
  const current = Number(db.exec("SELECT COALESCE(MAX(version), 0) FROM app_migrations")[0]?.values[0]?.[0] ?? 0);
  const latest = MIGRATIONS.at(-1)?.version ?? 0;
  if (current > latest) {
    throw new DbError("database_unavailable", "Banco criado por uma versão mais nova do CreatorDoc.");
  }
  for (const m of MIGRATIONS.filter((m) => m.version > current)) {
    db.exec("BEGIN");
    try {
      db.exec(m.sql);
      db.run("INSERT INTO app_migrations (version, name, checksum, applied_at) VALUES (?, ?, '', ?)", [
        m.version,
        m.name,
        Date.now(),
      ]);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw toDbError(e);
    }
  }
}

export class SqlJsDriver implements SqlDriver {
  constructor(
    readonly kind: "browser" | "memory",
    private readonly db: Database,
    private readonly onWrite?: () => void,
  ) {}

  static async open(
    SQL: SqlJsStatic,
    kind: "browser" | "memory",
    data?: Uint8Array,
    onWrite?: (db: Database) => void,
  ): Promise<SqlJsDriver> {
    const db = data ? new SQL.Database(data) : new SQL.Database();
    db.exec("PRAGMA foreign_keys = ON;");
    db.create_function("fold", (v: unknown) => (typeof v === "string" ? fold(v) : v));
    migrate(db);
    return new SqlJsDriver(kind, db, onWrite ? () => onWrite(db) : undefined);
  }

  async select<T = Row>(sql: string, params?: SqlValue[]): Promise<T[]> {
    guard(sql);
    let stmt;
    try {
      stmt = this.db.prepare(sql);
    } catch (e) {
      throw toDbError(e);
    }
    try {
      stmt.bind(bind(params));
      const out: T[] = [];
      while (stmt.step()) out.push(stmt.getAsObject() as T);
      return out;
    } catch (e) {
      throw toDbError(e);
    } finally {
      stmt.free();
    }
  }

  async batch(statements: Statement[]): Promise<{ rowsAffected: number }> {
    statements.forEach((s) => guard(s.sql));
    let rowsAffected = 0;
    this.db.exec("BEGIN");
    try {
      for (const s of statements) {
        this.db.run(s.sql, bind(s.params));
        rowsAffected += this.db.getRowsModified();
      }
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw toDbError(e);
    }
    this.onWrite?.();
    return { rowsAffected };
  }

  /** Test helper: raw access for assertions. Not used by the app. */
  raw(): Database {
    return this.db;
  }
}
