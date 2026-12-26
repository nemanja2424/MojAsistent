-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/015_search_usage.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Koliko je pretraga interneta poslato Tavily-ju u mesecu, zajedno za sve naloge. Jedna obicna pretraga je jedan kredit.
CREATE TABLE search_usage (
  month    date PRIMARY KEY CHECK (extract(day FROM month) = 1),
  searches integer NOT NULL CHECK (searches >= 0)
);
GRANT SELECT, INSERT, UPDATE ON search_usage TO mojasistent_app;

INSERT INTO schema_migrations (version) VALUES ('015_search_usage');
COMMIT;
