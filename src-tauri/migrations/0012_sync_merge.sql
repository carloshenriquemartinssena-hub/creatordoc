-- IMUNIXX 0.16.0: sincronização sem perda (docs/adr/0016-sincronizacao.md,
-- "Atualização 0.16"). Only new, empty tables: existing rows are not touched.

-- Local: what each device knows of every row's history, as a version vector
-- ({"<device>": n}). It tells an edit made without seeing the other device's
-- (both kept, merged) from one made after it (the newer simply replaces).
CREATE TABLE sync_clock (
  entity    TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  vv        TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (entity, entity_id)
) STRICT;

-- Local: a field both devices filled with different values (a title, an @).
-- The newer value is kept in the row; the other waits here, and the person can
-- use it with one tap (Configurações → Sincronização → Diferenças).
CREATE TABLE sync_conflicts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  entity       TEXT    NOT NULL,
  entity_id    TEXT    NOT NULL,
  field        TEXT    NOT NULL,
  kept         TEXT    NOT NULL,      -- JSON value kept in the row
  other        TEXT    NOT NULL,      -- JSON value of the other device
  other_at     INTEGER NOT NULL,      -- when the other value was written
  other_device TEXT,
  created_at   INTEGER NOT NULL,
  resolved_at  INTEGER
) STRICT;
CREATE UNIQUE INDEX idx_sync_conflicts_unique ON sync_conflicts (entity, entity_id, field, other);

-- Local: where a file that came from another device is kept on this one.
CREATE TABLE sync_files (
  path       TEXT PRIMARY KEY,        -- the path as the other device stored it
  local_path TEXT NOT NULL,           -- this device's copy (path or content address)
  sha256     TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

-- Synced: files a device carried to the user's Google Drive (optional, off
-- until the person turns it on). The file itself is `imx1-f-<sha256>` in the
-- app's hidden Drive folder; this row tells the other devices it is there.
CREATE TABLE file_copies (
  id          TEXT PRIMARY KEY,
  path        TEXT NOT NULL CHECK (length(trim(path)) > 0),
  name        TEXT NOT NULL DEFAULT '',
  size_bytes  INTEGER NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
  sha256      TEXT NOT NULL,
  uploader    TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  deleted_at  INTEGER,
  version     INTEGER NOT NULL DEFAULT 1,
  device_id   TEXT
) STRICT;
CREATE UNIQUE INDEX idx_file_copies_path ON file_copies (path) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_file_copies_ins AFTER INSERT ON file_copies WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('file_copies', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_file_copies_upd AFTER UPDATE ON file_copies WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('file_copies', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
