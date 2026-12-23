-- IMUNIXX 0.12.0: how the creator appears (name, photo, @ on each network),
-- for the future Comunidade (monthly highlights). Only new columns with
-- defaults: existing rows keep every value. The photo is a small JPEG data URL
-- (256 px, cut square on the device); it syncs like the rest of the profile.

ALTER TABLE creator_profiles ADD COLUMN display_name TEXT NOT NULL DEFAULT '';
ALTER TABLE creator_profiles ADD COLUMN handles TEXT NOT NULL DEFAULT '{}';
ALTER TABLE creator_profiles ADD COLUMN avatar TEXT NOT NULL DEFAULT '';
