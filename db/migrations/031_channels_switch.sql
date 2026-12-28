-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/031_channels_switch.sql
SET client_encoding = 'UTF8';
BEGIN;

-- „Omoguci kanale“ u podesavanjima Rajke, za sve naloge. Kad je iskljuceno, „Sve“, kanali i poslovi se ne vide, a ostaju u bazi.
ALTER TABLE settings ADD COLUMN has_channels boolean NOT NULL DEFAULT true;

INSERT INTO schema_migrations (version) VALUES ('031_channels_switch');
COMMIT;
