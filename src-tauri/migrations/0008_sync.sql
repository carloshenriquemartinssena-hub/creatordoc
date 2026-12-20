-- IMUNIXX · migration 0008 · sincronização pelo Google Drive (docs/adr/0016-sincronizacao.md)
--
-- Two devices can create rows that collide on a unique rule (the same tag name,
-- say) before they first meet. The older row (lower UUIDv7 id) is kept on every
-- device; the other is soft-deleted and remembered here, so rows that still
-- point at it are moved to the kept one when they arrive. Local table: it is
-- never sent, and it holds no data of the user beyond ids.

CREATE TABLE sync_merges (
  entity     TEXT    NOT NULL,
  from_id    TEXT    NOT NULL,
  to_id      TEXT    NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (entity, from_id)
) STRICT;
