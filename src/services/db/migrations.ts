// The single source of the schema is src-tauri/migrations/*.sql.
const files = import.meta.glob("../../../src-tauri/migrations/*.sql", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

export interface MigrationFile {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: MigrationFile[] = Object.entries(files)
  .map(([path, sql]) => {
    const match = /(\d{4})_([\w-]+)\.sql$/.exec(path);
    if (!match) throw new Error(`Nome de migração inválido: ${path}`);
    return { version: Number(match[1]), name: match[2]!, sql };
  })
  .sort((a, b) => a.version - b.version);
