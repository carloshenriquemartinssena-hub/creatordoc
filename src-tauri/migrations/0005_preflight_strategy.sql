-- IMUNIXX update: Creator Preflight, Content Strategy and Experiments
-- (docs/adr/0009-preflight-strategy-experiments.md).
-- Nothing here changes or removes existing rows: columns are added with
-- defaults and every new table starts empty.

-- ─── Content: the materials a review reads ──────────────────────────────────
-- The script ("roteiro") and the expected length were missing from the card.
ALTER TABLE content_items ADD COLUMN script TEXT NOT NULL DEFAULT '';
ALTER TABLE content_items ADD COLUMN duration_seconds INTEGER
  CHECK (duration_seconds IS NULL OR (duration_seconds BETWEEN 1 AND 86400));
-- Order of the episode inside its series (Content Series Builder).
ALTER TABLE content_items ADD COLUMN series_position REAL;

-- ─── Series: from a label to a plan ─────────────────────────────────────────
ALTER TABLE series ADD COLUMN objective TEXT NOT NULL DEFAULT '';
ALTER TABLE series ADD COLUMN audience TEXT NOT NULL DEFAULT '';
ALTER TABLE series ADD COLUMN format TEXT NOT NULL DEFAULT '';
ALTER TABLE series ADD COLUMN platform TEXT
  CHECK (platform IS NULL OR platform IN ('youtube', 'tiktok', 'instagram'));
ALTER TABLE series ADD COLUMN cadence_days INTEGER
  CHECK (cadence_days IS NULL OR (cadence_days BETWEEN 1 AND 90));
ALTER TABLE series ADD COLUMN status TEXT NOT NULL DEFAULT 'active'
  CHECK (status IN ('active', 'paused', 'finished'));

-- ─── Creator Preflight ──────────────────────────────────────────────────────
-- A review is one subject (content or idea) checked for one platform.
-- Every evaluation is a run: a frozen copy of what was read, the methodology
-- version and the findings, so old reports keep their meaning.
CREATE TABLE preflight_reviews (
  id             TEXT PRIMARY KEY,
  subject_type   TEXT NOT NULL CHECK (subject_type IN ('content', 'idea')),
  subject_id     TEXT NOT NULL,
  platform       TEXT NOT NULL CHECK (platform IN ('youtube', 'tiktok', 'instagram')),
  format         TEXT NOT NULL DEFAULT '',
  title          TEXT NOT NULL DEFAULT '',   -- snapshot for lists, survives renames
  approved_at    INTEGER,
  approved_run_id TEXT,
  approval_note  TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE INDEX idx_preflight_reviews_subject ON preflight_reviews (subject_type, subject_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_preflight_reviews_updated ON preflight_reviews (updated_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE preflight_runs (
  id          TEXT PRIMARY KEY,
  review_id   TEXT NOT NULL REFERENCES preflight_reviews (id) ON DELETE CASCADE,
  number      INTEGER NOT NULL CHECK (number >= 1),
  methodology TEXT NOT NULL,
  inputs      TEXT NOT NULL DEFAULT '{}',   -- JSON: the materials as they were read
  analyses    TEXT NOT NULL DEFAULT '[]',   -- JSON: which analyses ran, and why not
  limitations TEXT NOT NULL DEFAULT '[]',   -- JSON: what could not be checked
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE INDEX idx_preflight_runs_review ON preflight_runs (review_id, number DESC);

CREATE TABLE preflight_findings (
  id        TEXT PRIMARY KEY,
  review_id TEXT NOT NULL REFERENCES preflight_reviews (id) ON DELETE CASCADE,
  run_id    TEXT NOT NULL REFERENCES preflight_runs (id) ON DELETE CASCADE,
  analysis  TEXT NOT NULL CHECK (analysis IN ('quality', 'hook', 'cover', 'persona')),
  rule      TEXT NOT NULL,                  -- stable id of the criterion
  kind      TEXT NOT NULL CHECK (kind IN ('objective', 'opportunity', 'subjective')),
  field     TEXT NOT NULL DEFAULT '',       -- title, description, script, cover…
  title     TEXT NOT NULL CHECK (length(trim(title)) > 0),
  evidence  TEXT NOT NULL DEFAULT '',
  why       TEXT NOT NULL DEFAULT '',
  action    TEXT NOT NULL DEFAULT '',
  reference TEXT NOT NULL DEFAULT '',       -- where the rule comes from
  suggestion TEXT,                          -- proposed text for `field`, applied only on request
  source    TEXT NOT NULL DEFAULT 'rule' CHECK (source IN ('rule', 'ai')),
  state     TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'applied', 'dismissed', 'resolved')),
  note      TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE INDEX idx_preflight_findings_run ON preflight_findings (run_id) WHERE deleted_at IS NULL;

-- Cover versions: a small preview made on this computer, never the original.
CREATE TABLE preflight_covers (
  id        TEXT PRIMARY KEY,
  review_id TEXT NOT NULL REFERENCES preflight_reviews (id) ON DELETE CASCADE,
  label     TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL DEFAULT '',
  width     INTEGER NOT NULL CHECK (width > 0),
  height    INTEGER NOT NULL CHECK (height > 0),
  bytes     INTEGER NOT NULL CHECK (bytes >= 0),
  preview   TEXT NOT NULL,                  -- JPEG data URL, at most 480 px
  metrics   TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE INDEX idx_preflight_covers_review ON preflight_covers (review_id) WHERE deleted_at IS NULL;

-- Audience personas: written by the creator, used only for labelled simulations.
CREATE TABLE personas (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  description TEXT NOT NULL DEFAULT '',
  assumptions TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;

-- ─── Creator Experiments ────────────────────────────────────────────────────
CREATE TABLE experiments (
  id                 TEXT PRIMARY KEY,
  title              TEXT NOT NULL CHECK (length(trim(title)) > 0),
  hypothesis         TEXT NOT NULL DEFAULT '',
  variable           TEXT NOT NULL CHECK (variable IN
                       ('hook', 'title', 'thumbnail', 'duration', 'format', 'time', 'other')),
  variable_note      TEXT NOT NULL DEFAULT '',
  other_changes      TEXT NOT NULL DEFAULT '[]',  -- JSON: other variables that also changed
  platform           TEXT CHECK (platform IS NULL OR platform IN ('youtube', 'tiktok', 'instagram')),
  control_content_id TEXT REFERENCES content_items (id) ON DELETE SET NULL,
  variant_content_id TEXT REFERENCES content_items (id) ON DELETE SET NULL,
  control_note       TEXT NOT NULL DEFAULT '',
  variant_note       TEXT NOT NULL DEFAULT '',
  metrics            TEXT NOT NULL DEFAULT '[]',  -- JSON: names decided before the test
  success_criteria   TEXT NOT NULL DEFAULT '',
  window_days        INTEGER NOT NULL DEFAULT 7 CHECK (window_days BETWEEN 1 AND 365),
  starts_on          TEXT CHECK (starts_on IS NULL OR starts_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  context            TEXT NOT NULL DEFAULT '',
  status             TEXT NOT NULL DEFAULT 'planned' CHECK (status IN
                       ('planned', 'running', 'concluded', 'cancelled')),
  verdict            TEXT CHECK (verdict IS NULL OR verdict IN ('supported', 'not_supported', 'inconclusive')),
  conclusion         TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE INDEX idx_experiments_updated ON experiments (updated_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE experiment_results (
  id            TEXT PRIMARY KEY,
  experiment_id TEXT NOT NULL REFERENCES experiments (id) ON DELETE CASCADE,
  arm           TEXT NOT NULL CHECK (arm IN ('control', 'variant')),
  metric        TEXT NOT NULL CHECK (length(trim(metric)) > 0),
  value         REAL NOT NULL,
  observed_on   TEXT NOT NULL CHECK (observed_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  note          TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE INDEX idx_experiment_results_exp ON experiment_results (experiment_id) WHERE deleted_at IS NULL;

-- ─── Change log for the new tables ──────────────────────────────────────────
CREATE TRIGGER trg_preflight_reviews_ins AFTER INSERT ON preflight_reviews WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('preflight_reviews', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_preflight_reviews_upd AFTER UPDATE ON preflight_reviews WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('preflight_reviews', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_preflight_runs_ins AFTER INSERT ON preflight_runs WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('preflight_runs', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_preflight_runs_upd AFTER UPDATE ON preflight_runs WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('preflight_runs', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_preflight_findings_ins AFTER INSERT ON preflight_findings WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('preflight_findings', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_preflight_findings_upd AFTER UPDATE ON preflight_findings WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('preflight_findings', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_preflight_covers_ins AFTER INSERT ON preflight_covers WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('preflight_covers', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_preflight_covers_upd AFTER UPDATE ON preflight_covers WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('preflight_covers', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_personas_ins AFTER INSERT ON personas WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('personas', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_personas_upd AFTER UPDATE ON personas WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('personas', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_experiments_ins AFTER INSERT ON experiments WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('experiments', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_experiments_upd AFTER UPDATE ON experiments WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('experiments', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_experiment_results_ins AFTER INSERT ON experiment_results WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('experiment_results', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_experiment_results_upd AFTER UPDATE ON experiment_results WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('experiment_results', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
