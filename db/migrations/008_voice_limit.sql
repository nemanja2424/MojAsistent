-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/008_voice_limit.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Granica naseg brojaca znakova. Uvek tacno jedan red, a nikad preko besplatnih milion.
CREATE TABLE voice_settings (
  id              integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  character_limit integer NOT NULL CHECK (character_limit BETWEEN 1 AND 1000000)
);
INSERT INTO voice_settings (character_limit) VALUES (150);
GRANT SELECT, UPDATE ON voice_settings TO mojasistent_app;

INSERT INTO schema_migrations (version) VALUES ('008_voice_limit');
COMMIT;
