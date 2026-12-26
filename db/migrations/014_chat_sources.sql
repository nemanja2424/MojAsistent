-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/014_chat_sources.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Strane sa interneta na koje se Rajkin odgovor poziva: [{"url": "...", "title": "..."}]
ALTER TABLE chat_messages ADD COLUMN sources jsonb NOT NULL DEFAULT '[]';

INSERT INTO schema_migrations (version) VALUES ('014_chat_sources');
COMMIT;
