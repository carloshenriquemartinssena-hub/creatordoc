-- CreatorDoc · migration 0002 · content scheduling (Fase 1, etapa 1.2)
--
-- A content item can be planned for a day without a time ("dia inteiro").
-- For those rows scheduled_at holds local midnight of that day in scheduled_tz,
-- and the calendar shows the same day wherever the user opens the app.
ALTER TABLE content_items
  ADD COLUMN scheduled_all_day INTEGER NOT NULL DEFAULT 0 CHECK (scheduled_all_day IN (0, 1));

-- Calendar range queries look at the publication date as well.
CREATE INDEX idx_content_published ON content_items (published_at) WHERE deleted_at IS NULL;
