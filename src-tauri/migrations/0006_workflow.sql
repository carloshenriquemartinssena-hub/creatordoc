-- IMUNIXX 0.4.0: Asset Manager and content templates (Phase 2 — Workflow).
-- Only new, empty tables: existing rows are not touched.

-- ─── Asset Manager ──────────────────────────────────────────────────────────
-- A reference to the user's original file, never a copy. The same file is
-- listed once (case-insensitive path, as on Windows).
CREATE TABLE assets (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  path        TEXT NOT NULL CHECK (length(trim(path)) > 0),
  kind        TEXT NOT NULL DEFAULT 'other' CHECK (kind IN
                ('video', 'image', 'thumbnail', 'audio', 'logo', 'document', 'reference', 'other')),
  ext         TEXT NOT NULL DEFAULT '',
  size_bytes  INTEGER CHECK (size_bytes IS NULL OR size_bytes >= 0),
  modified_at INTEGER,             -- file's own modification time, when known
  checked_at  INTEGER,             -- last time the app looked for the file
  missing     INTEGER NOT NULL DEFAULT 0 CHECK (missing IN (0, 1)),
  notes       TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  deleted_at  INTEGER,
  version     INTEGER NOT NULL DEFAULT 1,
  device_id   TEXT
) STRICT;
CREATE UNIQUE INDEX idx_assets_path ON assets (path COLLATE NOCASE) WHERE deleted_at IS NULL;
CREATE INDEX idx_assets_kind ON assets (kind) WHERE deleted_at IS NULL;

CREATE TABLE asset_tags (
  id         TEXT PRIMARY KEY,
  asset_id   TEXT NOT NULL REFERENCES assets (id) ON DELETE CASCADE,
  tag_id     TEXT NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE UNIQUE INDEX idx_asset_tags_unique ON asset_tags (asset_id, tag_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_asset_tags_tag ON asset_tags (tag_id);

CREATE TABLE content_assets (
  id              TEXT PRIMARY KEY,
  content_item_id TEXT NOT NULL REFERENCES content_items (id) ON DELETE CASCADE,
  asset_id        TEXT NOT NULL REFERENCES assets (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE UNIQUE INDEX idx_content_assets_unique ON content_assets (content_item_id, asset_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_content_assets_asset ON content_assets (asset_id);

-- ─── Templates ──────────────────────────────────────────────────────────────
-- A starting point for a new content: what to fill in, never a finished piece.
CREATE TABLE content_templates (
  id               TEXT PRIMARY KEY,
  name             TEXT NOT NULL CHECK (length(trim(name)) > 0),
  description      TEXT NOT NULL DEFAULT '',
  title            TEXT NOT NULL DEFAULT '',     -- suggested title, may be empty
  notes            TEXT NOT NULL DEFAULT '',
  script           TEXT NOT NULL DEFAULT '',     -- script skeleton
  platforms        TEXT NOT NULL DEFAULT '[]',   -- JSON: [{ platform, format }]
  checklist        TEXT NOT NULL DEFAULT '[]',   -- JSON: ["step", ...]
  priority         TEXT NOT NULL DEFAULT 'none' CHECK (priority IN ('none', 'low', 'medium', 'high', 'urgent')),
  duration_seconds INTEGER CHECK (duration_seconds IS NULL OR (duration_seconds BETWEEN 1 AND 86400)),
  used_count       INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE UNIQUE INDEX idx_content_templates_name ON content_templates (name COLLATE NOCASE) WHERE deleted_at IS NULL;

-- ─── Change log for the new tables ──────────────────────────────────────────
CREATE TRIGGER trg_assets_ins AFTER INSERT ON assets WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('assets', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_assets_upd AFTER UPDATE ON assets WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('assets', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_asset_tags_ins AFTER INSERT ON asset_tags WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('asset_tags', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_asset_tags_upd AFTER UPDATE ON asset_tags WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('asset_tags', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_content_assets_ins AFTER INSERT ON content_assets WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('content_assets', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_content_assets_upd AFTER UPDATE ON content_assets WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('content_assets', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_content_templates_ins AFTER INSERT ON content_templates WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('content_templates', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_content_templates_upd AFTER UPDATE ON content_templates WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('content_templates', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
