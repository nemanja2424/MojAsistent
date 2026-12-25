-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/002_login.sql
SET client_encoding = 'UTF8';
BEGIN;

-- NULL znaci da lozinka jos nije izabrana, pa aplikacija nudi njeno pravljenje.
ALTER TABLE settings ADD COLUMN password_hash text;

CREATE TABLE login_attempts (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  attempted_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO schema_migrations (version) VALUES ('002_login');
COMMIT;
