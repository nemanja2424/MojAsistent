-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/007_voice_reset.sql
SET client_encoding = 'UTF8';
BEGIN;

-- characters je sve sto je poslato Google-u i nikad se ne smanjuje.
-- reset_at pamti koliko je bilo poslato u trenutku reseta, pa je potroseno = characters - reset_at.
ALTER TABLE voice_usage
  ADD COLUMN reset_at integer NOT NULL DEFAULT 0,
  ADD CHECK (reset_at BETWEEN 0 AND characters);

INSERT INTO schema_migrations (version) VALUES ('007_voice_reset');
COMMIT;
