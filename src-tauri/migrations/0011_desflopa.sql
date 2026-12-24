-- IMUNIXX 0.14.0: Desflopa (docs/adr/0021-desflopa.md). One row per Autópsia
-- of a video that did not perform. Only a new, empty table: existing rows are
-- not touched. The video file and the screenshots never enter the database:
-- only what was measured from them (numbers, small preview frames) and what
-- the creator typed. Syncs like every other table (ADR 0016).

CREATE TABLE autopsies (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL DEFAULT '',
  platform     TEXT,
  intention    TEXT NOT NULL DEFAULT '',
  posted_at    TEXT NOT NULL DEFAULT '',
  caption      TEXT NOT NULL DEFAULT '',
  script       TEXT NOT NULL DEFAULT '',
  video_name   TEXT NOT NULL DEFAULT '',
  -- For the list: one small preview frame and the one-line conclusion.
  thumb        TEXT NOT NULL DEFAULT '',
  headline     TEXT NOT NULL DEFAULT '',
  -- JSON: what was measured on the device (frames, audio, preview frames).
  measurements TEXT NOT NULL DEFAULT '{}',
  -- JSON: numbers from the platform (views, average watched, likes…).
  metrics      TEXT NOT NULL DEFAULT '{}',
  -- JSON: retention curve points [{"t": seconds, "pct": 0-100}].
  retention    TEXT NOT NULL DEFAULT '[]',
  -- JSON: the creator's video that worked, as the personal ruler.
  hit          TEXT NOT NULL DEFAULT '{}',
  -- JSON: the optional AI reading and rebuilt script, with the model name.
  ai           TEXT NOT NULL DEFAULT '{}',
  -- The new version the creator writes in the Vacina.
  new_script   TEXT NOT NULL DEFAULT '',
  content_id   TEXT,
  experiment_id TEXT,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  deleted_at   INTEGER,
  version      INTEGER NOT NULL DEFAULT 1,
  device_id    TEXT
) STRICT;
CREATE INDEX idx_autopsies_updated ON autopsies (updated_at DESC) WHERE deleted_at IS NULL;

-- ─── Sync log ───────────────────────────────────────────────────────────────
CREATE TRIGGER trg_autopsies_ins AFTER INSERT ON autopsies WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('autopsies', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_autopsies_upd AFTER UPDATE ON autopsies WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('autopsies', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
