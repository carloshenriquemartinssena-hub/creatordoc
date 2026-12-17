-- Expansion phase B: Creator Productivity (docs/SPEC-EXPANSION.md §7, ADR 0005).

-- ─── Goals: more metrics and an optional platform ────────────────────────────
-- SQLite cannot change a CHECK in place, so the table is rebuilt and every row
-- copied (the table had no interface before this version, but nothing is lost).
CREATE TABLE goals_v4 (
  id         TEXT PRIMARY KEY,
  period     TEXT NOT NULL CHECK (period IN ('week', 'month')),
  metric     TEXT NOT NULL CHECK (metric IN
               ('ideas_created', 'scripts_written', 'content_produced', 'content_published',
                'work_sessions', 'work_minutes', 'active_days')),
  target     INTEGER NOT NULL CHECK (target > 0 AND target <= 100000),
  platform   TEXT CHECK (platform IS NULL OR platform IN ('youtube', 'tiktok', 'instagram')),
  is_active  INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;

INSERT INTO goals_v4 (id, period, metric, target, platform, is_active, created_at, updated_at, deleted_at, version, device_id)
SELECT id, period, metric, MIN(target, 100000), NULL, is_active, created_at, updated_at, deleted_at, version, device_id FROM goals;

DROP TRIGGER trg_goals_ins;
DROP TRIGGER trg_goals_upd;
DROP TABLE goals;
ALTER TABLE goals_v4 RENAME TO goals;

CREATE TRIGGER trg_goals_ins AFTER INSERT ON goals WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('goals', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_goals_upd AFTER UPDATE ON goals WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('goals', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;

-- ─── Work sessions: time the creator chose to record ─────────────────────────
-- Recorded by hand inside CreatorDoc only; nothing is monitored (§7).
CREATE TABLE work_sessions (
  id              TEXT PRIMARY KEY,
  kind            TEXT NOT NULL CHECK (kind IN
                    ('ideation', 'scripting', 'recording', 'editing', 'thumbnail',
                     'publishing_prep', 'publishing', 'repurposing', 'other')),
  content_item_id TEXT REFERENCES content_items (id) ON DELETE SET NULL,
  started_at      INTEGER NOT NULL,      -- UTC epoch ms (noon of local_date when time_known = 0)
  time_known      INTEGER NOT NULL DEFAULT 0 CHECK (time_known IN (0, 1)),
  local_date      TEXT NOT NULL CHECK (local_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  minutes         INTEGER NOT NULL CHECK (minutes BETWEEN 1 AND 1440),
  note            TEXT NOT NULL DEFAULT '',
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  deleted_at      INTEGER,
  version         INTEGER NOT NULL DEFAULT 1,
  device_id       TEXT
) STRICT;
CREATE INDEX idx_work_sessions_date ON work_sessions (local_date) WHERE deleted_at IS NULL;
CREATE INDEX idx_work_sessions_content ON work_sessions (content_item_id) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_work_sessions_ins AFTER INSERT ON work_sessions WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('work_sessions', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_work_sessions_upd AFTER UPDATE ON work_sessions WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('work_sessions', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;

-- ─── What the creator said about an insight or recommendation ───────────────
CREATE TABLE recommendation_feedback (
  id         TEXT PRIMARY KEY,
  kind       TEXT NOT NULL,              -- e.g. 'bottleneck', 'frequency_drop'
  subject    TEXT NOT NULL,              -- stable key of what it was about, e.g. 'editing'
  verdict    TEXT NOT NULL CHECK (verdict IN ('useful', 'dismissed')),
  evidence   TEXT NOT NULL DEFAULT '',   -- the text shown, kept for the record
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  version    INTEGER NOT NULL DEFAULT 1,
  device_id  TEXT
) STRICT;
CREATE INDEX idx_feedback_subject ON recommendation_feedback (kind, subject) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_recommendation_feedback_ins AFTER INSERT ON recommendation_feedback WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('recommendation_feedback', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_recommendation_feedback_upd AFTER UPDATE ON recommendation_feedback WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('recommendation_feedback', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;

-- Stage history is read by period (time in stage, scripts written).
CREATE INDEX IF NOT EXISTS idx_content_history_stage ON content_history (field, created_at) WHERE deleted_at IS NULL;
