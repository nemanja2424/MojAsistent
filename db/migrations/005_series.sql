-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/005_series.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Tabela series je do sada bila prazna. Svaki termin je red u items (series_id, occurrence_date).
ALTER TABLE series
  ADD COLUMN owner_id        bigint NOT NULL REFERENCES users (id),
  ADD COLUMN is_private      boolean NOT NULL DEFAULT false,
  ADD COLUMN kind            text NOT NULL DEFAULT 'task' CHECK (kind IN ('task', 'decision')),
  ADD COLUMN note            text NOT NULL DEFAULT '',
  ADD COLUMN end_time        time,
  -- Do kog dana su termini vec napravljeni. Zato se obrisan termin ne pravi ponovo.
  ADD COLUMN generated_until date NOT NULL,
  ADD CHECK (end_time IS NULL OR "time" IS NOT NULL);

INSERT INTO schema_migrations (version) VALUES ('005_series');
COMMIT;
