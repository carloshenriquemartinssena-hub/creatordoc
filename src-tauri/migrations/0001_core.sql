-- CreatorDoc · migration 0001 · core schema (Fase 1)
--
-- Conventions (see docs/adr/0002-data-model.md):
--   * Synchronisable rows use UUIDv7 text ids and carry
--     created_at / updated_at / deleted_at (epoch ms, UTC), version and device_id.
--   * Deletes of synchronisable rows are soft (deleted_at) so they can propagate
--     to other devices as tombstones.
--   * Every insert/update on a synchronisable table is recorded in sync_changes by
--     triggers, unless sync_metadata.applying_remote is set (used by the sync
--     engine while applying changes that came from another device).
--   * app_migrations is owned by the migration runner, not by this file.

-- ─── Local / sync infrastructure ─────────────────────────────────────────────

CREATE TABLE sync_metadata (
  key   TEXT PRIMARY KEY,
  value TEXT
) STRICT;

CREATE TABLE sync_devices (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  platform     TEXT NOT NULL,
  is_current   INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0, 1)),
  created_at   INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
) STRICT;

CREATE TABLE sync_changes (
  seq        INTEGER PRIMARY KEY AUTOINCREMENT,
  entity     TEXT    NOT NULL,
  entity_id  TEXT    NOT NULL,
  op         TEXT    NOT NULL CHECK (op IN ('insert', 'update')),
  version    INTEGER NOT NULL,
  device_id  TEXT,
  created_at INTEGER NOT NULL,
  synced_at  INTEGER
) STRICT;
CREATE INDEX idx_sync_changes_pending ON sync_changes (synced_at) WHERE synced_at IS NULL;
CREATE INDEX idx_sync_changes_entity  ON sync_changes (entity, entity_id);

CREATE TABLE user_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,           -- JSON
  updated_at INTEGER NOT NULL
) STRICT;

-- Backups are self-describing files in <app data>/backups (kind and timestamp in
-- the file name). They are deliberately NOT tracked in a table: restoring a backup
-- would rewind such a table and lose the record of newer backups.

-- ─── Organisation ────────────────────────────────────────────────────────────

CREATE TABLE series (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  description TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  deleted_at  INTEGER,
  version     INTEGER NOT NULL DEFAULT 1,
  device_id   TEXT
) STRICT;
CREATE UNIQUE INDEX idx_series_name ON series (name COLLATE NOCASE) WHERE deleted_at IS NULL;

CREATE TABLE tags (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL CHECK (length(trim(name)) > 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE UNIQUE INDEX idx_tags_name ON tags (name COLLATE NOCASE) WHERE deleted_at IS NULL;

-- ─── Content ─────────────────────────────────────────────────────────────────

CREATE TABLE content_items (
  id             TEXT PRIMARY KEY,
  title          TEXT NOT NULL CHECK (length(trim(title)) > 0),
  description    TEXT NOT NULL DEFAULT '',
  notes          TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'planned' CHECK (status IN
                   ('idea', 'planned', 'in_production', 'in_review', 'scheduled', 'published', 'cancelled')),
  stage          TEXT NOT NULL DEFAULT 'backlog' CHECK (stage IN
                   ('backlog', 'approved', 'scripting', 'recording', 'editing', 'review', 'ready', 'published')),
  priority       TEXT NOT NULL DEFAULT 'none' CHECK (priority IN ('none', 'low', 'medium', 'high', 'urgent')),
  board_position REAL NOT NULL DEFAULT 0,
  scheduled_at   INTEGER,              -- UTC epoch ms
  scheduled_tz   TEXT,                 -- IANA zone the user planned in
  due_at         INTEGER,
  published_at   INTEGER,
  file_path      TEXT,                 -- reference to the original file, never a copy
  idea_id        TEXT REFERENCES ideas (id) ON DELETE SET NULL,
  series_id      TEXT REFERENCES series (id) ON DELETE SET NULL,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  deleted_at     INTEGER,
  version        INTEGER NOT NULL DEFAULT 1,
  device_id      TEXT
) STRICT;
CREATE INDEX idx_content_scheduled ON content_items (scheduled_at) WHERE deleted_at IS NULL;
CREATE INDEX idx_content_stage     ON content_items (stage, board_position) WHERE deleted_at IS NULL;
CREATE INDEX idx_content_idea      ON content_items (idea_id);

CREATE TABLE content_platforms (
  id              TEXT PRIMARY KEY,
  content_item_id TEXT NOT NULL REFERENCES content_items (id) ON DELETE CASCADE,
  platform        TEXT NOT NULL CHECK (platform IN ('youtube', 'tiktok', 'instagram')),
  format          TEXT NOT NULL DEFAULT 'video',
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  deleted_at      INTEGER,
  version         INTEGER NOT NULL DEFAULT 1,
  device_id       TEXT
) STRICT;
CREATE UNIQUE INDEX idx_content_platform_unique
  ON content_platforms (content_item_id, platform) WHERE deleted_at IS NULL;

-- Card checklist ("subtarefas" do Production Board).
CREATE TABLE tasks (
  id              TEXT PRIMARY KEY,
  content_item_id TEXT NOT NULL REFERENCES content_items (id) ON DELETE CASCADE,
  title           TEXT NOT NULL CHECK (length(trim(title)) > 0),
  is_done         INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0, 1)),
  position        REAL NOT NULL DEFAULT 0,
  due_at          INTEGER,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  deleted_at      INTEGER,
  version         INTEGER NOT NULL DEFAULT 1,
  device_id       TEXT
) STRICT;
CREATE INDEX idx_tasks_content ON tasks (content_item_id, position);

-- Append-only change history for board cards.
CREATE TABLE content_history (
  id              TEXT PRIMARY KEY,
  content_item_id TEXT NOT NULL REFERENCES content_items (id) ON DELETE CASCADE,
  field           TEXT NOT NULL,
  old_value       TEXT,
  new_value       TEXT,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  deleted_at      INTEGER,
  version         INTEGER NOT NULL DEFAULT 1,
  device_id       TEXT
) STRICT;
CREATE INDEX idx_content_history_item ON content_history (content_item_id, created_at DESC);

CREATE TABLE calendar_events (
  id              TEXT PRIMARY KEY,
  title           TEXT NOT NULL CHECK (length(trim(title)) > 0),
  notes           TEXT NOT NULL DEFAULT '',
  starts_at       INTEGER NOT NULL,
  ends_at         INTEGER,
  all_day         INTEGER NOT NULL DEFAULT 0 CHECK (all_day IN (0, 1)),
  timezone        TEXT NOT NULL,
  content_item_id TEXT REFERENCES content_items (id) ON DELETE SET NULL,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  deleted_at      INTEGER,
  version         INTEGER NOT NULL DEFAULT 1,
  device_id       TEXT
) STRICT;
CREATE INDEX idx_calendar_events_start ON calendar_events (starts_at) WHERE deleted_at IS NULL;

-- ─── Ideas ───────────────────────────────────────────────────────────────────

CREATE TABLE ideas (
  id              TEXT PRIMARY KEY,
  title           TEXT NOT NULL CHECK (length(trim(title)) > 0),
  description     TEXT NOT NULL DEFAULT '',
  notes           TEXT NOT NULL DEFAULT '',
  category        TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL DEFAULT 'new' CHECK (status IN
                    ('new', 'reviewing', 'approved', 'converted', 'archived')),
  is_favorite     INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0, 1)),
  series_id       TEXT REFERENCES series (id) ON DELETE SET NULL,
  content_item_id TEXT REFERENCES content_items (id) ON DELETE SET NULL,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  deleted_at      INTEGER,
  version         INTEGER NOT NULL DEFAULT 1,
  device_id       TEXT
) STRICT;
CREATE INDEX idx_ideas_status   ON ideas (status)   WHERE deleted_at IS NULL;
CREATE INDEX idx_ideas_category ON ideas (category) WHERE deleted_at IS NULL;
CREATE INDEX idx_ideas_updated  ON ideas (updated_at DESC);

CREATE TABLE idea_tags (
  id         TEXT PRIMARY KEY,
  idea_id    TEXT NOT NULL REFERENCES ideas (id) ON DELETE CASCADE,
  tag_id     TEXT NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE UNIQUE INDEX idx_idea_tags_unique ON idea_tags (idea_id, tag_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_idea_tags_tag ON idea_tags (tag_id);

-- "references" is an SQL keyword, hence reference_links.
CREATE TABLE reference_links (
  id         TEXT PRIMARY KEY,
  owner_type TEXT NOT NULL CHECK (owner_type IN ('idea', 'content')),
  owner_id   TEXT NOT NULL,
  url        TEXT NOT NULL DEFAULT '',
  title      TEXT NOT NULL DEFAULT '',
  note       TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE INDEX idx_reference_links_owner ON reference_links (owner_type, owner_id);

-- ─── Consistency ─────────────────────────────────────────────────────────────

CREATE TABLE activities (
  id          TEXT PRIMARY KEY,
  type        TEXT NOT NULL CHECK (type IN
                ('idea_created', 'content_in_production', 'content_published', 'content_distributed', 'manual')),
  occurred_at INTEGER NOT NULL,        -- UTC epoch ms
  local_date  TEXT NOT NULL CHECK (local_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  entity_type TEXT,                    -- 'idea' | 'content' | NULL for manual entries
  entity_id   TEXT,
  title       TEXT NOT NULL DEFAULT '', -- snapshot, survives later renames/deletes
  note        TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  deleted_at  INTEGER,
  version     INTEGER NOT NULL DEFAULT 1,
  device_id   TEXT
) STRICT;
CREATE INDEX idx_activities_date   ON activities (local_date) WHERE deleted_at IS NULL;
CREATE INDEX idx_activities_recent ON activities (occurred_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_activities_entity ON activities (entity_type, entity_id);

CREATE TABLE goals (
  id         TEXT PRIMARY KEY,
  period     TEXT NOT NULL CHECK (period IN ('week', 'month')),
  metric     TEXT NOT NULL CHECK (metric IN ('ideas_created', 'content_produced', 'content_published', 'active_days')),
  target     INTEGER NOT NULL CHECK (target > 0),
  is_active  INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;

-- ─── Change log triggers ─────────────────────────────────────────────────────
-- One pair per synchronisable table. Kept explicit (no dynamic SQL in SQLite).

CREATE TRIGGER trg_series_ins AFTER INSERT ON series WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('series', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_series_upd AFTER UPDATE ON series WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('series', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;

CREATE TRIGGER trg_tags_ins AFTER INSERT ON tags WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('tags', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_tags_upd AFTER UPDATE ON tags WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('tags', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;

CREATE TRIGGER trg_content_items_ins AFTER INSERT ON content_items WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('content_items', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_content_items_upd AFTER UPDATE ON content_items WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('content_items', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;

CREATE TRIGGER trg_content_platforms_ins AFTER INSERT ON content_platforms WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('content_platforms', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_content_platforms_upd AFTER UPDATE ON content_platforms WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('content_platforms', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;

CREATE TRIGGER trg_tasks_ins AFTER INSERT ON tasks WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('tasks', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_tasks_upd AFTER UPDATE ON tasks WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('tasks', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;

CREATE TRIGGER trg_content_history_ins AFTER INSERT ON content_history WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('content_history', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;

CREATE TRIGGER trg_calendar_events_ins AFTER INSERT ON calendar_events WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('calendar_events', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_calendar_events_upd AFTER UPDATE ON calendar_events WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('calendar_events', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;

CREATE TRIGGER trg_ideas_ins AFTER INSERT ON ideas WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('ideas', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_ideas_upd AFTER UPDATE ON ideas WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('ideas', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;

CREATE TRIGGER trg_idea_tags_ins AFTER INSERT ON idea_tags WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('idea_tags', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_idea_tags_upd AFTER UPDATE ON idea_tags WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('idea_tags', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;

CREATE TRIGGER trg_reference_links_ins AFTER INSERT ON reference_links WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('reference_links', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_reference_links_upd AFTER UPDATE ON reference_links WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('reference_links', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;

CREATE TRIGGER trg_activities_ins AFTER INSERT ON activities WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('activities', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_activities_upd AFTER UPDATE ON activities WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('activities', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;

CREATE TRIGGER trg_goals_ins AFTER INSERT ON goals WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('goals', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_goals_upd AFTER UPDATE ON goals WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('goals', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
