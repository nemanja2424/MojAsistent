-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/020_rajka_settings.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Podesavanja Rajke za svaki nalog (RajkaSettings u src/lib/rajka-settings.ts). Ono cega nema u `data` ima pocetnu vrednost.
CREATE TABLE rajka_settings (
  user_id    bigint PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  data       jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(data) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON rajka_settings TO mojasistent_app;

-- Internet, granica kredita i prikazi izabrani u ovom chatu. Prazno u starim chatovima: tada vaze podesavanja naloga.
ALTER TABLE chats ADD COLUMN options jsonb;

INSERT INTO schema_migrations (version) VALUES ('020_rajka_settings');
COMMIT;
