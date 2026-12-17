-- Expansion phase A: the shared Creator Profile (docs/SPEC-EXPANSION.md §8).
--
-- One row per user, with the fixed id 'creator-profile' instead of a UUIDv7:
-- every device edits the same profile, so a future sync merges one entity
-- instead of two competing "first profiles" (ADR 0004).
-- List fields are JSON arrays of short strings, validated by the repository.

CREATE TABLE creator_profiles (
  id                  TEXT PRIMARY KEY CHECK (id = 'creator-profile'),
  main_niche          TEXT NOT NULL DEFAULT '',
  secondary_niches    TEXT NOT NULL DEFAULT '[]',
  audience            TEXT NOT NULL DEFAULT '',
  language            TEXT NOT NULL DEFAULT 'pt-BR',
  region              TEXT NOT NULL DEFAULT 'BR',
  platforms           TEXT NOT NULL DEFAULT '[]',
  formats             TEXT NOT NULL DEFAULT '[]',
  objectives          TEXT NOT NULL DEFAULT '[]',
  posts_per_week      INTEGER CHECK (posts_per_week IS NULL OR (posts_per_week BETWEEN 0 AND 50)),
  avoid_topics        TEXT NOT NULL DEFAULT '[]',
  communication_style TEXT NOT NULL DEFAULT '',
  learn_from_content  INTEGER NOT NULL DEFAULT 0 CHECK (learn_from_content IN (0, 1)),
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL,
  deleted_at          INTEGER,
  version             INTEGER NOT NULL DEFAULT 1,
  device_id           TEXT
) STRICT;

CREATE TRIGGER trg_creator_profiles_ins AFTER INSERT ON creator_profiles WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('creator_profiles', NEW.id, 'insert', NEW.version, NEW.device_id, NEW.updated_at); END;
CREATE TRIGGER trg_creator_profiles_upd AFTER UPDATE ON creator_profiles WHEN (SELECT value FROM sync_metadata WHERE key = 'applying_remote') IS NULL
BEGIN INSERT INTO sync_changes (entity, entity_id, op, version, device_id, created_at) VALUES ('creator_profiles', NEW.id, 'update', NEW.version, NEW.device_id, NEW.updated_at); END;
