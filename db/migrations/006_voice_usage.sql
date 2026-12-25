-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/006_voice_usage.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Koliko je znakova poslato Google glasu u mesecu, zajedno za sve naloge.
CREATE TABLE voice_usage (
  month      date PRIMARY KEY CHECK (extract(day FROM month) = 1),
  characters integer NOT NULL CHECK (characters >= 0)
);
GRANT SELECT, INSERT, UPDATE ON voice_usage TO mojasistent_app;

INSERT INTO schema_migrations (version) VALUES ('006_voice_usage');
COMMIT;
