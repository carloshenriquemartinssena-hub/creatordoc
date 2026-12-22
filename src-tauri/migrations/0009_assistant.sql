-- IMUNIXX 0.9.0: the Assistant (docs/adr/0018-assistente.md). Conversations
-- with the AI the person connected. Only new, empty tables: existing rows are
-- not touched. They sync like every other table (ADR 0016), so a conversation
-- started on the computer can be read on the phone.

CREATE TABLE assistant_threads (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE INDEX idx_assistant_threads_updated ON assistant_threads (updated_at DESC) WHERE deleted_at IS NULL;

-- One row per turn. `context` names what the app sent with the question
-- (profile, contents, ideas…), as shown before sending; `applied` lists the
-- suggested actions the person accepted, so they are not offered twice.
CREATE TABLE assistant_messages (
  id         TEXT PRIMARY KEY,
  thread_id  TEXT NOT NULL REFERENCES assistant_threads (id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content    TEXT NOT NULL DEFAULT '',
  provider   TEXT NOT NULL DEFAULT '',
  model      TEXT NOT NULL DEFAULT '',
  context    TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'done' CHECK (status IN ('done', 'stopped')),
  applied    TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE INDEX idx_assistant_messages_thread ON assistant_messages (thread_id, created_at) WHERE deleted_at IS NULL;

-- ─── Sync log ───────────────────────────────────────────────────────────────
CREATE TRIGGER trg_assistant_threads_ins AFTER INSERT ON assistant_threads WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('assistant_threads', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_assistant_threads_upd AFTER UPDATE ON assistant_threads WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('assistant_threads', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_assistant_messages_ins AFTER INSERT ON assistant_messages WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('assistant_messages', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_assistant_messages_upd AFTER UPDATE ON assistant_messages WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('assistant_messages', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
