-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/018_search_keys.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Tavily kljuceva ima vise, pa se krediti broje za svaki posebno. Ime je deo imena promenljive iz .env.local.
-- Sve do sada je potrosio prvi kljuc.
ALTER TABLE search_usage ADD COLUMN key_name text CHECK (key_name <> '');
UPDATE search_usage SET key_name = 'jneca2004';
ALTER TABLE search_usage ALTER COLUMN key_name SET NOT NULL;
ALTER TABLE search_usage DROP CONSTRAINT search_usage_pkey;
ALTER TABLE search_usage ADD PRIMARY KEY (month, key_name);

INSERT INTO schema_migrations (version) VALUES ('018_search_keys');
COMMIT;
