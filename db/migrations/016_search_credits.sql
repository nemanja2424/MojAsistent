-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/016_search_credits.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Tavily usluge ne kostaju isto, pa se umesto pretraga broje krediti. Do sada je svaka pretraga bila jedan kredit.
ALTER TABLE search_usage RENAME COLUMN searches TO credits;

INSERT INTO schema_migrations (version) VALUES ('016_search_credits');
COMMIT;
