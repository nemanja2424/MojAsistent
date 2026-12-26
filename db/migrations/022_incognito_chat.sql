-- Pokrece se kao postgres, nad bazom mojasistent:
--   psql -U postgres -d mojasistent -v ON_ERROR_STOP=1 -f db/migrations/022_incognito_chat.sql
SET client_encoding = 'UTF8';
BEGIN;

-- Inkognito chat ne ulazi u listu i brise se kad se napusti, a najkasnije posle INCOGNITO_HOURS (src/lib/chats.ts).
ALTER TABLE chats
  ADD COLUMN is_incognito boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT chats_incognito_private CHECK (is_private OR NOT is_incognito);
CREATE INDEX chats_incognito_idx ON chats (updated_at) WHERE is_incognito;

INSERT INTO schema_migrations (version) VALUES ('022_incognito_chat');
COMMIT;
