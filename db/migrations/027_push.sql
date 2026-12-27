-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/027_push.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Tabela iz 001 jos nije koriscena. Obavestenja pripadaju prijavi, pa odjava uredjaja gasi i njih.
ALTER TABLE push_subscriptions
  DROP COLUMN device_name,
  ADD COLUMN session_id bigint NOT NULL UNIQUE REFERENCES sessions (id) ON DELETE CASCADE;

INSERT INTO schema_migrations (version) VALUES ('027_push');
COMMIT;
