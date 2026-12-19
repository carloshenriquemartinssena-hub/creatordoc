-- IMUNIXX 0.5.0: Carousel Studio, Publisher (preparation) and Creator Analytics
-- (imported reports). Only new, empty tables: existing rows are not touched.

-- ─── Carousel Studio ────────────────────────────────────────────────────────
-- Its own architecture, apart from the Publisher (spec §11). Images are
-- references to the user's files, never copies.
CREATE TABLE carousels (
  id              TEXT PRIMARY KEY,
  title           TEXT NOT NULL CHECK (length(trim(title)) > 0),
  platform        TEXT NOT NULL DEFAULT 'instagram' CHECK (platform IN ('instagram', 'tiktok')),
  ratio           TEXT NOT NULL DEFAULT '4:5' CHECK (ratio IN ('1:1', '4:5', '9:16')),
  theme           TEXT NOT NULL DEFAULT '{}',   -- JSON: colors, font, alignment, numbering
  content_item_id TEXT REFERENCES content_items (id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE INDEX idx_carousels_updated ON carousels (updated_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE carousel_slides (
  id          TEXT PRIMARY KEY,
  carousel_id TEXT NOT NULL REFERENCES carousels (id) ON DELETE CASCADE,
  position    REAL NOT NULL,
  layout      TEXT NOT NULL DEFAULT 'text' CHECK (layout IN ('cover', 'text', 'list', 'image', 'cta')),
  heading     TEXT NOT NULL DEFAULT '',
  body        TEXT NOT NULL DEFAULT '',
  image_path  TEXT,
  background  TEXT,                              -- '#rrggbb' or NULL for the theme's
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE INDEX idx_carousel_slides_order ON carousel_slides (carousel_id, position) WHERE deleted_at IS NULL;

-- ─── Publisher ──────────────────────────────────────────────────────────────
-- What goes out, prepared and checked per destination. Until an official API
-- is connected, a destination ends in the platform's own app: the person marks
-- it published (optionally with the link). Nothing here pretends to publish.
CREATE TABLE publications (
  id              TEXT PRIMARY KEY,
  title           TEXT NOT NULL CHECK (length(trim(title)) > 0),
  caption         TEXT NOT NULL DEFAULT '',
  file_path       TEXT,
  content_item_id TEXT REFERENCES content_items (id),
  carousel_id     TEXT REFERENCES carousels (id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE INDEX idx_publications_updated ON publications (updated_at DESC) WHERE deleted_at IS NULL;

-- One row per destination, each with its own text, date and status
-- (a problem on one never holds back the others, spec §9).
CREATE TABLE publication_targets (
  id             TEXT PRIMARY KEY,
  publication_id TEXT NOT NULL REFERENCES publications (id) ON DELETE CASCADE,
  platform       TEXT NOT NULL CHECK (platform IN ('youtube', 'tiktok', 'instagram')),
  format         TEXT NOT NULL DEFAULT '',
  title          TEXT NOT NULL DEFAULT '',       -- YouTube title; empty elsewhere
  caption        TEXT,                            -- NULL: the publication's caption
  scheduled_at   INTEGER,
  scheduled_tz   TEXT,
  status         TEXT NOT NULL DEFAULT 'draft' CHECK (status IN
                   ('draft', 'scheduled', 'requires_user_action', 'published', 'skipped')),
  published_at   INTEGER,
  published_url  TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE UNIQUE INDEX idx_publication_targets_unique ON publication_targets (publication_id, platform) WHERE deleted_at IS NULL;
CREATE INDEX idx_publication_targets_when ON publication_targets (scheduled_at) WHERE deleted_at IS NULL;

-- ─── Creator Analytics ──────────────────────────────────────────────────────
-- Reports the person exports from YouTube Studio, TikTok and Instagram and
-- imports here. Numbers are what the file says; nothing is estimated.
CREATE TABLE analytics_imports (
  id          TEXT PRIMARY KEY,
  platform    TEXT NOT NULL CHECK (platform IN ('youtube', 'tiktok', 'instagram')),
  file_name   TEXT NOT NULL DEFAULT '',
  kind        TEXT NOT NULL DEFAULT 'posts' CHECK (kind IN ('posts', 'daily')),
  period_from TEXT,                               -- YYYY-MM-DD, when the file says
  period_to   TEXT,
  row_count   INTEGER NOT NULL DEFAULT 0,
  columns     TEXT NOT NULL DEFAULT '{}',         -- JSON: which file column fed each metric
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;

-- One row per post (kind 'posts') or per day (kind 'daily'). NULL: the report
-- did not have that metric.
CREATE TABLE analytics_rows (
  id              TEXT PRIMARY KEY,
  import_id       TEXT NOT NULL REFERENCES analytics_imports (id) ON DELETE CASCADE,
  platform        TEXT NOT NULL CHECK (platform IN ('youtube', 'tiktok', 'instagram')),
  external_id     TEXT NOT NULL DEFAULT '',       -- the platform's id or link, when given
  title           TEXT NOT NULL DEFAULT '',
  day             TEXT,                           -- publish day or the day of a daily row
  views           INTEGER,
  likes           INTEGER,
  comments        INTEGER,
  shares          INTEGER,
  saves           INTEGER,
  followers       INTEGER,                        -- gained in the period
  watch_minutes   REAL,
  content_item_id TEXT REFERENCES content_items (id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE INDEX idx_analytics_rows_import ON analytics_rows (import_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_analytics_rows_day ON analytics_rows (platform, day) WHERE deleted_at IS NULL;

-- ─── Sync log ───────────────────────────────────────────────────────────────
CREATE TRIGGER trg_carousels_ins AFTER INSERT ON carousels WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('carousels', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_carousels_upd AFTER UPDATE ON carousels WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('carousels', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_carousel_slides_ins AFTER INSERT ON carousel_slides WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('carousel_slides', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_carousel_slides_upd AFTER UPDATE ON carousel_slides WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('carousel_slides', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_publications_ins AFTER INSERT ON publications WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('publications', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_publications_upd AFTER UPDATE ON publications WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('publications', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_publication_targets_ins AFTER INSERT ON publication_targets WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('publication_targets', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_publication_targets_upd AFTER UPDATE ON publication_targets WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('publication_targets', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_analytics_imports_ins AFTER INSERT ON analytics_imports WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('analytics_imports', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_analytics_imports_upd AFTER UPDATE ON analytics_imports WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('analytics_imports', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_analytics_rows_ins AFTER INSERT ON analytics_rows WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('analytics_rows', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_analytics_rows_upd AFTER UPDATE ON analytics_rows WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('analytics_rows', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
