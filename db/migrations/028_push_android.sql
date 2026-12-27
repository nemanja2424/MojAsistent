-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/028_push_android.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Android aplikacija nema kljuceve, a u `endpoint` je njen Firebase token.
ALTER TABLE push_subscriptions
  ALTER COLUMN p256dh DROP NOT NULL,
  ALTER COLUMN auth DROP NOT NULL,
  ADD CHECK ((p256dh IS NULL) = (auth IS NULL));

INSERT INTO schema_migrations (version) VALUES ('028_push_android');
COMMIT;
